"use strict";
/* TreadLab app tests -- the screens, not the engine. Run by /_test/.

   Each test opens the real index.html + app.js in a frame whose storage,
   downloads and pop-ups are stand-ins, then clicks and types as a person
   would. Your own saved plan is never read or written. */

import { buildExport, describeFit, parseFit, writeActivityFit } from "../engine/index.js";

const results = [];
const check = (label, ok, detail = "") =>
  results.push({ label, ok: !!ok, detail: ok ? "" : String(detail) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------- the test frame */
async function openApp(saved = null) {
  const html = await (await fetch("../index.html")).text();
  const setup = `<base href="${new URL("../", location.href)}"><script>(() => {
    const box = new Map(${JSON.stringify(saved ? [["treadlab", saved]] : [])});
    Object.defineProperty(window, "localStorage", { value: {
      getItem: (k) => (box.has(k) ? box.get(k) : null),
      setItem: (k, v) => { box.set(k, String(v)); },
      removeItem: (k) => { box.delete(k); } } });
    window.__alerts = []; window.__errors = [];
    window.alert = (m) => { window.__alerts.push(String(m)); };
    window.confirm = () => true;
    window.addEventListener("error", (e) => window.__errors.push(e.message));
    HTMLAnchorElement.prototype.click = function () {};
    URL.createObjectURL = (b) => { window.__blob = b; return "#"; };
  })();</script>`;
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:absolute;left:-3000px;width:1000px;height:900px";
  const loaded = new Promise((r) => { frame.onload = r; });
  frame.srcdoc = html.replace("<head>", "<head>" + setup);
  document.body.appendChild(frame);
  await loaded;
  const w = frame.contentWindow, d = frame.contentDocument;
  const app = {
    w, d, TL: w.TL,
    $: (s) => d.querySelector(s),
    text: (s) => d.querySelector(s).textContent,
    click: (s) => d.querySelector(s).dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true })),
    type: (s, v) => {
      const el = d.querySelector(s);
      if (el.type === "checkbox") el.checked = v; else el.value = v;
      el.dispatchEvent(new w.Event("input", { bubbles: true }));
    },
    saved: () => w.localStorage.getItem("treadlab"),
    plan: (...segs) => { w.TL.state.plan = segs.map(w.TL.normSeg); w.TL.renderPlan(); },
    load: (name, bytes) => w.TL.onHrFile({
      name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }),
    exported: async () => {
      w.__blob = null;
      await w.TL.exportFit();
      if (!w.__blob) throw new Error("no file: " + d.querySelector("#exportStatus").textContent);
      return parseFit(new Uint8Array(await w.__blob.arrayBuffer()));
    },
    close: () => frame.remove(),
  };
  return app;
}

async function withApp(saved, fn) {
  const app = await openApp(saved);
  try { await fn(app); } finally { app.close(); }
}

const START = 1_790_000_000;
const watchFile = (extra = {}, opts = {}) => writeActivityFit(
  Array.from({ length: 601 }, (_, t) => ({ time: START + t, speed: 2.5, dist: 2.5 * t, hr: 140, ...extra })),
  { sport: "running", ...opts });
const RUN = { mode: "time", len: "10:00", speed: 9 };

/* ---------------------------------------------------------------- tests */
const tests = {
  async "plan table"() {
    await withApp(null, (a) => {
      check("app: opens with the example plan", a.TL && a.d.querySelectorAll("#segTable tbody tr").length === 3);
      a.plan({ mode: "distTime", len: "5", timeLen: "29:59" });
      check("app: pace never shows 60 seconds", a.text("#segTable .pace") === "6:00/km", a.text("#segTable .pace"));
      a.plan({ mode: "distTime", len: "5", timeLen: "27:30" });
      check("app: ordinary pace unchanged", a.text("#segTable .pace") === "5:30/km", a.text("#segTable .pace"));

      a.plan({ mode: "distTime", len: "11,3", timeLen: "30:10" });
      check("app: 11,3 km means 11.3 km", Math.abs(a.TL.state.planBuild.totals.dist - 11300) < 0.01,
            a.TL.state.planBuild.totals.dist);
      a.plan({ mode: "time", len: "7,5", speed: 9 });
      check("app: 7,5 minutes means 7:30", a.TL.state.planBuild.totals.duration === 450,
            a.TL.state.planBuild.totals.duration);
      check("app: a readable length is not marked", !a.$("#segTable .len").classList.contains("warn"));
      a.type("#segTable .len", "ten");
      check("app: text it cannot read is marked", a.$("#segTable .len").classList.contains("warn"));
      a.type("#segTable .len", "10:30");
      check("app: the mark clears once it is readable", !a.$("#segTable .len").classList.contains("warn")
            && a.TL.state.planBuild.totals.duration === 630);
    });
  },

  async "saved plan"() {
    let saved;
    await withApp(null, (a) => {
      a.plan(RUN, { ...RUN, len: "5:00" });
      a.type("#segTable tbody tr:nth-child(2) .speed", "");
      check("app: a blank speed adds nothing", a.TL.state.planBuild.totals.duration === 600);
      saved = a.saved();
    });
    await withApp(saved, (a) => {
      check("app: a blank speed is still blank after a reload",
            a.TL.state.planBuild.totals.duration === 600, a.TL.state.planBuild.totals.duration);
    });
  },

  async "metres typed as km"() {
    let saved;
    await withApp(null, (a) => {
      a.plan({ mode: "dist", len: "5", speed: 9 });
      a.type("#segTable .len", "5000");
      check("app: 5000 km does not break the page", a.w.__errors.length === 0, a.w.__errors[0]);
      check("app: 5000 km explains itself", /metres/.test(a.text("#planTotals")), a.text("#planTotals"));
      a.click("#usePlan");
      check("app: 5000 km cannot be used as a plan", a.w.__alerts.length === 1
            && !a.$("#tab-finish").classList.contains("active"), a.w.__alerts.join());
      a.type("#gpsLoc", "nemo"); // any setting change saves the plan too
      saved = a.saved();
    });
    await withApp(saved, (a) => {
      check("app: opens again with that plan saved", !!a.TL && a.w.__errors.length === 0, a.w.__errors[0]);
      a.click('[data-tab="live"]');
      check("app: and its tabs still work", a.$("#tab-live").classList.contains("active"));
    });
    await withApp(null, (a) => {
      a.plan({ mode: "time", len: "47:00:00", speed: 5 });
      a.click("#usePlan");
      check("app: a 47-hour plan still draws", a.w.__errors.length === 0
            && a.TL.state.activity.records.length === 47 * 3600 + 1, a.w.__errors[0]);
    });
  },

  async "watch file and start time"() {
    await withApp(null, async (a) => {
      a.plan(RUN); a.click("#usePlan");
      a.type("#startTime", "2026-12-24T07:15:00");
      const own = a.$("#startTime").value;
      await a.load("watch.fit", watchFile());
      const adopted = a.$("#startTime").value;
      check("app: a watch file sets the start time", adopted !== own && a.$("#startTime").disabled);
      a.click("#hrClear");
      check("app: removing the file puts your start time back",
            a.$("#startTime").value === own && !a.$("#startTime").disabled, a.$("#startTime").value);
      await a.load("watch.fit", watchFile());
      a.type("#adoptStart", false);
      check("app: so does unticking the box", a.$("#startTime").value === own, a.$("#startTime").value);
      a.type("#adoptStart", true);
      check("app: ticking it again uses the watch's", a.$("#startTime").value === adopted);
      await a.load("broken.fit", new Uint8Array(50));
      check("app: so does a file that cannot be read", a.$("#startTime").value === own, a.$("#startTime").value);
    });
  },

  async "half-second offset"() {
    await withApp(null, async (a) => {
      a.plan(RUN); a.click("#usePlan");
      await a.load("watch.fit", watchFile());
      for (const off of ["0.5", "-0.5", "30"]) {
        a.type("#hrOffset", off);
        const ts = (await a.exported()).records.map((r) => r.t);
        check(`app: offset ${off} s keeps one record per second`,
              ts.every((t, i) => i === 0 || t - ts[i - 1] === 1), `${new Set(ts).size} of ${ts.length} differ`);
      }
    });
  },

  async "cadence"() {
    await withApp(null, async (a) => {
      a.plan({ ...RUN, cad: 170 }); a.click("#usePlan");
      let f = await a.exported();
      check("app: 170 steps/min for a run is stored as 85 strides/min", f.records[5].cad === 85, f.records[5].cad);
      a.$("#sportSel").value = "running/treadmill";
      f = await a.exported();
      check("app: the same for a treadmill run", f.records[5].cad === 85, f.records[5].cad);
      a.$("#sportSel").value = "cycling/virtual_activity";
      f = await a.exported();
      check("app: a ride's rpm is stored as typed", f.records[5].cad === 170, f.records[5].cad);
    });
    await withApp(null, async (a) => {
      a.plan(RUN); a.click("#usePlan");
      await a.load("watch.fit", watchFile({ cad: 84 }));
      check("app: copy-cadence starts ticked", a.$("#copyCad").checked);
      let f = await a.exported();
      check("app: the watch's own cadence is copied unchanged", f.records[5].cad === 84, f.records[5].cad);
      a.plan({ ...RUN, cad: 154 }); a.click("#usePlan");
      check("app: typing a cadence later unticks copy-cadence", !a.$("#copyCad").checked);
      f = await a.exported();
      check("app: so the typed cadence is what gets exported", f.records[5].cad === 77, f.records[5].cad);
      a.plan(RUN); a.click("#usePlan");
      check("app: a plan without cadence ticks it again", a.$("#copyCad").checked);
    });
  },

  async "live run"() {
    await withApp(null, async (a) => {
      check("app: nothing is recorded before start", a.TL.live.recs.length === 0, a.TL.live.recs.length);
      a.click('[data-tab="live"]');
      a.TL.liveAdjust(-4, 0);
      a.click("#liveStart");
      a.TL.live.startedWall -= 5000; // five seconds pass
      a.click("#liveStart");         // pause
      const kmh = a.TL.live.recs.map((r) => +(r.speed * 3.6).toFixed(1));
      check("app: every second has the speed you set", kmh.length === 6 && kmh.every((v) => v === 5), kmh.join());
      a.click("#liveFinish");
      check("app: finish run hands over the recording",
            a.TL.state.activity.records.length === 6 && a.$("#tab-finish").classList.contains("active"));
      a.click("#liveReset");
      check("app: discard leaves nothing behind", a.TL.live.recs.length === 0, a.TL.live.recs.length);
    });
  },

  async "file names"() {
    await withApp(null, async (a) => {
      a.plan(RUN); a.click("#usePlan");
      const name = '<img src=x onerror="window.__ran=1">.fit';
      await a.load(name, watchFile());
      await wait(200);
      check("app: a file name is shown as text, never run",
            !a.w.__ran && !a.$("#hrInfo img") && a.text("#hrInfo").includes(name), a.text("#hrInfo"));
    });
  },

  async "engine limits"() {
    const seen = (m) => describeFit(watchFile({}, { manufacturer: m })).device;
    check("reader: 294 is COROS", seen(294) === "COROS", seen(294));
    check("reader: 63 is not COROS", seen(63) !== "COROS", seen(63));
    const n = 2 * 86400;
    let bytes = 0, err = "";
    try {
      bytes = buildExport({ start_epoch: START, laps: [], gps: false,
        records: Array.from({ length: n }, (_, t) => ({ t, speed: 2, dist: 2 * t, alt: 0, hr: 120, cad: 80 })) }).fit.length;
    } catch (e) { err = e.message; }
    check("engine: the longest allowed activity exports", bytes > n * 10, err);
  },

  async "service worker"() {
    const code = await (await fetch("../sw.js")).text();
    const on = {}, store = new Set(["treadlab-v0.0.1", "someone-elses-app"]);
    let asked = [];
    const caches = {
      keys: async () => [...store],
      delete: async (k) => store.delete(k),
      open: async (k) => { store.add(k); return { addAll: async (list) => { asked = list; } }; },
    };
    const self = { addEventListener: (n, f) => { on[n] = f; }, skipWaiting() {}, clients: { claim() {} }, location };
    new Function("self", "caches", code)(self, caches);
    const run = async (n) => { let p; on[n]({ waitUntil: (x) => { p = x; } }); await p; };
    await run("install");
    check("offline copy: a new version is fetched fresh, not from the browser's cache",
          asked.length > 10 && asked.every((r) => r.cache === "reload"), asked[0]);
    await run("activate");
    check("offline copy: old TreadLab copies are removed", !store.has("treadlab-v0.0.1"));
    check("offline copy: other apps' copies are left alone", store.has("someone-elses-app"));
    const version = /const VERSION = "([^"]+)"/.exec(await (await fetch("../app.js")).text())[1];
    check("offline copy: its version matches the app's", store.has("treadlab-v" + version), [...store].join());
  },
};

export async function runAppTests() {
  results.length = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); } catch (e) { check(`app: "${name}" ran to the end`, false, e.message); }
  }
  const passed = results.filter((r) => r.ok).length;
  return { passed, failed: results.length - passed, results: results.slice() };
}
