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
import { WORKSPACE_ROLE_OPTIONS, getDashboardPathByRole } from "../src/lib/roles.js";

const chrome = process.env.CHROME_PATH || ["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);

test("fresh logins, account switching, module refresh and Back use only the current account", {
  skip: chrome ? false : "Set CHROME_PATH to run browser checks", timeout: 120000,
}, async (t) => {
  const profile = await mkdtemp(path.join(tmpdir(), "auth-navigation-test-"));
  let browser, socket, server;
  t.after(async () => {
    socket?.close();
    if (browser && browser.exitCode === null) { const exited = once(browser, "exit"); browser.kill(); await exited; }
    if (server) await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  });
  // Real login screen, auth provider, storage, cache, route guards and browser
  // history. Only transport/module contents are synthetic; no real account/API.
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const guards = app.slice(app.indexOf("const ProtectedRoute ="), app.indexOf("const LegacyDashboardRedirect ="));
  const entry = "virtual:auth-navigation-fixture.jsx";
  const fixture = `import React from 'react'; import {createRoot} from 'react-dom/client';
    import {BrowserRouter,Routes,Route,Navigate,Link,useLocation} from 'react-router-dom';
    import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
    import {AuthProvider} from '/src/context/AuthContext.jsx'; import {useAuth} from '/src/hooks/use-auth.js';
    import LoginPage from '/src/pages/LoginPage.jsx';
    import {getDashboardPathByRole,getFirstAllowedPathByRole,isScreenAllowed,SCREEN_PERMISSION_ROLES} from '/src/lib/roles.js';
    const useScreenPermissions=()=>({data:null,isLoading:false}); const ModuleFallback=()=>null;
    ${guards}
    function Module(){const {user,logout}=useAuth();const location=useLocation();
      const {data}=useQuery({queryKey:['projects'],queryFn:async()=>user._id});
      return <main><p id="account">{user._id}</p><p id="private-data">{data}</p><p id="path">{location.pathname}</p>
        {['/projects','/tasks','/stories','/chat'].map(url=><Link key={url} to={url} replace={false}>{url}</Link>)}
        <button id="logout" onClick={logout}>Logout</button></main>;}
    const client=new QueryClient({defaultOptions:{queries:{staleTime:60000,gcTime:900000,refetchOnMount:false,retry:false}}});
    createRoot(document.getElementById('root')).render(<BrowserRouter><QueryClientProvider client={client}><AuthProvider><Routes>
      <Route path="/login" element={<PublicRoute><LoginPage/></PublicRoute>}/>
      <Route path="*" element={<ProtectedRoute><Module/></ProtectedRoute>}/>
      </Routes></AuthProvider></QueryClientProvider></BrowserRouter>);`;
  const api = `import {readStoredSession} from '/src/lib/session.js';
    const roles=${JSON.stringify(WORKSPACE_ROLE_OPTIONS)};
    export const loginRequest=async({email})=>({token:email,user:{_id:email,role:roles[Number(email.split('-')[0])],email}});
    export const fetchCurrentUser=async()=>readStoredSession()?.user;
    export const registerRequest=async()=>({}); export const requestPasswordReset=async()=>({}); export const resetPassword=async()=>({});`;
  const bundle = await build({
    root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, logLevel: "error",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    plugins: [{ name: "auth-fixture", enforce: "pre", resolveId(id) {
      const normalized = id.replaceAll("\\", "/").replace(/\.js$/, "");
      if (id.endsWith(entry)) return "\0" + entry;
      for (const name of ["api", "socket", "chatStore"]) if (normalized.endsWith(`/src/lib/${name}`)) return `\0auth-${name}.js`;
    }, load(id) {
      if (id === "\0" + entry) return fixture;
      if (id === "\0auth-api.js") return api;
      if (id === "\0auth-socket.js") return "export const disconnectChatSocket=()=>{};";
      if (id === "\0auth-chatStore.js") return "export const useChatStore={getState:()=>({setCurrentUserId:()=>{}})};";
    } }, react()],
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    build: { write: false, minify: false, lib: { entry, name: "AuthFixture", formats: ["iife"] } },
  });
  const outputs = (Array.isArray(bundle) ? bundle : [bundle]).flatMap((result) => result.output);
  const code = outputs.filter((item) => item.type === "chunk").map((item) => item.code).join("\n");
  server = createServer((_req, res) => { res.setHeader("Content-Type", "text/html"); res.end(
    `<!doctype html><html><body><div id="root"></div><script>${code.replaceAll("</script", "<\\/script")}</script></body></html>`); });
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
    let result;
    try { result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); }
    catch (error) { throw Error(`${error.message}; expression: ${expression}`); }
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const waitFor = async (expression) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try { if (await evaluate(`Boolean(${expression})`)) return; }
      catch (error) { if (!/navigated or closed|Execution context was destroyed|Cannot find context/.test(error.message)) throw error; }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail(`Condition timed out: ${expression}; ${await evaluate("location.href+' '+document.body.innerText")}`);
  };
  const back = async () => {
    const history = await send("Page.getNavigationHistory");
    assert.ok(history.currentIndex > 0);
    await send("Page.navigateToHistoryEntry", { entryId: history.entries[history.currentIndex - 1].id });
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  const origin = `http://127.0.0.1:${server.address().port}`;
  await send("Page.navigate", { url: `${origin}/login?redirect=%2Fchat` });
  for (const [roleIndex, role] of WORKSPACE_ROLE_OPTIONS.entries()) {
    for (const account of ["first", "second"]) {
      await waitFor("document.querySelector('input[type=email]')");
      const email = `${roleIndex}-${account}@example.invalid`;
      await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
        for(const [type,value] of [['email',${JSON.stringify(email)}],['password','Synthetic-only-123!']]){
          const input=document.querySelector('input[type='+type+']');set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
      await evaluate("document.querySelector('form').requestSubmit()");
      await waitFor(`location.pathname===${JSON.stringify(getDashboardPathByRole(role))} && document.querySelector('#private-data')?.textContent===${JSON.stringify(email)}`);
      if (roleIndex !== 0 || account !== "first") {
        await back();
        // Back may reach an older authorized URL, but never old account content.
        await waitFor(`document.querySelector('#account')?.textContent===${JSON.stringify(email)}`);
        assert.equal(await evaluate("document.querySelector('#private-data').textContent"), email);
        assert.notEqual(await evaluate("location.pathname"), "/login");
      }
      await evaluate("document.querySelector('a[href=\"/tasks\"]').click()");
      await waitFor("location.pathname==='/tasks'");
      const module = ["/projects", "/tasks", "/stories", "/chat"][roleIndex % 4];
      await evaluate(`document.querySelector('a[href="${module}"]').click()`);
      await waitFor(`location.pathname===${JSON.stringify(module)}`);
      await send("Page.reload");
      await waitFor(`location.pathname===${JSON.stringify(module)} && document.querySelector('#private-data')?.textContent===${JSON.stringify(email)}`);
      await evaluate("document.querySelector('#logout').click()");
      await waitFor("location.pathname==='/login' && document.querySelector('input[type=email]')");
      assert.equal(await evaluate("location.search"), "");
      await back();
      await waitFor("location.pathname==='/login' && document.querySelector('input[type=email]') && !document.querySelector('#private-data')");
    }
  }
});
