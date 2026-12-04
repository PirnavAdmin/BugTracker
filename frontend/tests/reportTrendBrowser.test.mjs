import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { build } from "vite";
import react from "@vitejs/plugin-react-swc";

const chrome = process.env.CHROME_PATH || ["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);

test("real trend charts support pointer, touch, keyboard, zero values, bounded tooltips and existing date details", {
  skip: chrome ? false : "Set CHROME_PATH to run browser checks", timeout: 120000,
}, async (t) => {
  const profile = await mkdtemp(path.join(tmpdir(), "report-trend-test-"));
  let browser, socket, server;
  t.after(async () => {
    socket?.close();
    if (browser && browser.exitCode === null) { const exited = once(browser, "exit"); browser.kill(); await exited; }
    if (server) await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  });
  // Bundle the actual chart renderer and interaction component. Synthetic rows only;
  // production bundling avoids the dev server's dependency-optimization timing.
  const reports = readFileSync(new URL("../src/pages/ReportsPage.jsx", import.meta.url), "utf8");
  const chartSource = reports.slice(reports.indexOf("const JIRA_CHART_WIDTH"), reports.indexOf("const JiraBarChart"));
  const entry = "virtual:report-trend-fixture.jsx";
  const fixture = `import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {AreaChart as AreaChartIcon} from 'lucide-react';
    import ReportTrendInteraction from '/src/components/analytics/ReportTrendInteraction.jsx';
    import '/src/index.css';
    const CHART_GRID_COLOR='rgba(148,163,184,0.24)';
    const toNumber=value=>Number.isFinite(Number(value))?Number(value):0;
    const ChartFrame=({children})=><div style={{height:280}}>{children}</div>;
    const AnalyticsEmptyState=({title})=><p>{title}</p>;
    ${chartSource}
    const initialRows=[{label:'2026-11-30',created:3,completed:1},{label:'2026-12-01',created:0,completed:0},{label:'2026-12-02',created:2,completed:4}];
    window.drillCalls=[];
    function App(){const [rows,setRows]=useState(initialRows);window.setTestRows=setRows;
      return <main style={{padding:16}}>{['task','bug','single','empty'].map(id=><section id={id} key={id} style={{marginBottom:24}}>
        <JiraLineChart interactive data={id==='single'?initialRows.slice(0,1):id==='empty'?[]:rows}
          lines={[{key:'created',color:'#94a3b8'},{key:'completed',color:id==='bug'?'#dc2626':'#2563eb'}]}
          onDrill={id==='task'?row=>window.drillCalls.push(row):undefined}/></section>)}</main>;
    }createRoot(document.getElementById('root')).render(<App/>);`;
  const bundle = await build({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, logLevel: "error",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [{ name: "trend-fixture", resolveId: (id) => id.endsWith(entry) ? "\0" + entry : undefined,
      load: (id) => id === "\0" + entry ? fixture : undefined }, react()],
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    build: { write: false, minify: false, lib: { entry, name: "TrendFixture", formats: ["iife"] } },
  });
  const outputs = (Array.isArray(bundle) ? bundle : [bundle]).flatMap((result) => result.output);
  const code = outputs.filter((item) => item.type === "chunk").map((item) => item.code).join("\n");
  const css = outputs.filter((item) => item.fileName.endsWith(".css")).map((item) => item.source).join("\n");
  server = createServer((_req, res) => { res.setHeader("Content-Type", "text/html"); res.end(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${code.replaceAll("</script", "<\\/script")}</script></body></html>`); });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  browser = spawn(chrome, ["--headless=new", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const endpoint = await new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(Error("Chrome endpoint timed out")), 15000);
    browser.stderr.on("data", (chunk) => { stderr += chunk; const url = stderr.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]; if (url) { clearTimeout(timer); resolve(url); } });
    browser.once("error", reject);
  });
  socket = new WebSocket(endpoint); await once(socket, "open");
  let id = 0, sessionId;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data), request = pending.get(message.id);
    if (!request) return;
    clearTimeout(request.timer); pending.delete(message.id);
    message.error ? request.reject(Error(JSON.stringify(message.error))) : request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); reject(Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(requestId, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: requestId, method, params, sessionId }));
  });
  const targets = await send("Target.getTargets");
  sessionId = (await send("Target.attachToTarget", { targetId: targets.targetInfos.find((target) => target.type === "page").targetId, flatten: true })).sessionId;
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async (expression) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) { if (await evaluate(expression)) return; await new Promise((resolve) => setTimeout(resolve, 50)); }
    assert.fail(`Condition timed out: ${expression}; ${await evaluate("document.body.innerText")}`);
  };
  const slider = (chart) => `document.querySelector('#${chart} [role=slider]')`;
  const tooltip = (chart) => `document.querySelector('#${chart} [role=tooltip]')`;
  const key = async (name, code) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code: name, windowsVirtualKeyCode: code });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code });
  };
  const coords = (chart, ratio) => evaluate(`(()=>{const r=${slider(chart)}.getBoundingClientRect();return {x:r.left+r.width*${ratio},y:r.top+r.height/2}})()`);
  const mouse = async (chart, ratio) => send("Input.dispatchMouseEvent", { type: "mouseMoved", ...await coords(chart, ratio) });
  const bounded = (chart) => evaluate(`(()=>{const a=${slider(chart)}.getBoundingClientRect(),b=${tooltip(chart)}.getBoundingClientRect();return b.left>=a.left && b.right<=a.right+1 && b.top>=a.top && b.bottom<=a.bottom})()`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}` });
  await waitFor("document.querySelectorAll('[role=slider]').length===3");
  await mouse("task", 0.51);
  await waitFor(`${tooltip("task")}?.textContent.includes('1 December 2026')`);
  assert.deepEqual(await evaluate(`[...${tooltip("task")}.querySelectorAll('dd')].map(x=>x.textContent)`), ["0", "0"]);
  assert.equal(await evaluate("document.querySelectorAll('#task circle[r=\"9\"],#task circle[r=\"6\"]').length"), 2);
  assert.equal(await evaluate("document.querySelectorAll('#task line[stroke-dasharray=\"4 4\"]').length"), 1);
  assert.equal(await evaluate(`${tooltip("task")}.querySelectorAll('dd')[1].style.color`), "rgb(37, 99, 235)");
  await evaluate(`${slider("task")}.focus()`); await key("End", 35);
  await waitFor(`${slider("task")}.getAttribute('aria-valuenow')==='3'`);
  assert.match(await evaluate(`${slider("task")}.getAttribute('aria-valuetext')`), /2 December 2026.*Created: 2.*Completed: 4/);
  await key("Enter", 13); assert.equal(await evaluate("window.drillCalls[0].label"), "2026-12-02");
  await key("Home", 36); await key("ArrowRight", 39);
  await waitFor(`${slider("task")}.getAttribute('aria-valuenow')==='2'`);
  await key("Escape", 27); assert.equal(await evaluate(`Boolean(${tooltip("task")})`), false);
  for (const width of [1000, 375, 240]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const ratio of [0, 1]) { await mouse("task", ratio); await waitFor(`Boolean(${tooltip("task")})`); assert.ok(await bounded("task")); }
  }
  await evaluate("document.querySelector('#bug').scrollIntoView()");
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...await coords("bug", 0.1), id: 1 }] });
  await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...await coords("bug", 0.51), id: 1 }] });
  await waitFor(`${tooltip("bug")}?.textContent.includes('1 December 2026')`);
  await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...await coords("bug", 0.95), id: 1 }] });
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor(`${tooltip("bug")}?.textContent.includes('2 December 2026')`);
  assert.equal(await evaluate(`${tooltip("bug")}.querySelectorAll('dd')[1].style.color`), "rgb(220, 38, 38)");
  assert.ok(await bounded("bug"));
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...await coords("bug", 0.51), id: 2 }] });
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor(`${tooltip("bug")}?.textContent.includes('1 December 2026')`);
  assert.deepEqual(await evaluate(`[...${tooltip("bug")}.querySelectorAll('dd')].map(x=>x.textContent)`), ["0", "0"]);
  await evaluate(`${slider("single")}.focus()`); await key("End", 35);
  await waitFor(`${slider("single")}.getAttribute('aria-valuenow')==='1'`);
  assert.equal(await evaluate("document.querySelector('#empty').textContent"), "No chart data");
  assert.ok(await evaluate("document.querySelector('#task').textContent.includes('Date details')"));
  await evaluate("window.setTestRows([{label:'2026-12-03',created:0,completed:0}])");
  await waitFor(`!${tooltip("bug")}`);
  assert.ok(await evaluate("document.querySelector('#task').textContent.includes('2026-12-03')"));
});
