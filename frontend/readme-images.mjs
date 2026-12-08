// Makes the README's images from the demo page, with headless Chrome:
//
//   hero.png   the panel on a desktop and a phone, beside the name
//   panel.png  four pages of the panel
//   card.png   the dashboard card, light and dark
//
// into docs/images, where the README shows them from. It needs Google
// Chrome or Chromium, found where they usually are or named by CHROME, and
// the Overpass font (https://overpassfont.org) for the name.
//
//   npm run readme-images
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const OUT = here("../docs/images/");
const ICON = here("../custom_components/asustor/brand/icon@2x.png");
// Not the demo's own port, so this runs while the demo does.
const PORT = Number(process.env.PORT ?? 5180);
const DEMO = `http://127.0.0.1:${PORT}`;
const STUDIO = `${DEMO}/asustor/01JDEMO0STUDIO0000000000000`;
const CHROMES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

// The screenshots the images are made of.
const desktop = { width: 1440, height: 900, scale: 2 };
const phone = { width: 390, height: 844, scale: 3, mobile: true };
const PAGES = {
  overview: [`${STUDIO}/overview?theme=light&still`, desktop],
  phone: [`${STUDIO}/overview?theme=dark&still`, phone],
  storage: [`${STUDIO}/storage?theme=light&still`, desktop],
  drive: [`${STUDIO}/storage/m_2_1?theme=dark&still`, desktop],
  hardware: [`${STUDIO}/system/hardware?theme=dark&still`, desktop],
  apps: [`${STUDIO}/apps?theme=light&still`, desktop],
};
// The demo dashboard's cards are the Studio NAS, the Flash NAS, and the
// Studio NAS's drive bays alone (CARDS in demo/demo.ts). The light ones show
// a healthy NAS, the dark ones a NAS with problems.
const DASHBOARDS = {
  light: `${DEMO}/dashboard?theme=light&still`,
  dark: `${DEMO}/dashboard?theme=dark&still&issues`,
};

const CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; }
  body {
    position: relative;
    overflow: hidden;
    font-family: Overpass, "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    background:
      radial-gradient(900px 520px at 88% 18%, rgba(34, 211, 238, 0.3), transparent 65%),
      radial-gradient(700px 500px at 8% 100%, rgba(29, 78, 216, 0.45), transparent 70%),
      linear-gradient(135deg, #0a1638 0%, #11286b 48%, #0c5f7a 100%);
  }
  img { display: block; }
  /* A browser window around a page. */
  .window {
    position: absolute;
    border-radius: 12px;
    overflow: hidden;
    background: #fff;
    box-shadow: 0 32px 64px rgba(2, 6, 23, 0.45), 0 8px 20px rgba(2, 6, 23, 0.25), 0 0 0 1px rgba(255, 255, 255, 0.08);
  }
  .window .bar {
    height: 30px;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 0 12px;
    background: #e8ecf1;
    border-bottom: 1px solid #d5dbe3;
  }
  .window .bar i { width: 11px; height: 11px; border-radius: 50%; }
  .window .bar i:nth-child(1) { background: #ff5f57; }
  .window .bar i:nth-child(2) { background: #febc2e; }
  .window .bar i:nth-child(3) { background: #28c840; }
  .window .bar span {
    margin: 0 auto;
    padding: 3px 14px;
    border-radius: 6px;
    background: #f8fafc;
    color: #64748b;
    font: 500 11px -apple-system, "Helvetica Neue", Arial, sans-serif;
    transform: translateX(-24px);
  }
  .window.dark { background: #111; box-shadow: 0 32px 64px rgba(2, 6, 23, 0.5), 0 8px 20px rgba(2, 6, 23, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.12); }
  .window.dark .bar { background: #26292f; border-bottom-color: #17191d; }
  .window.dark .bar span { background: #1b1d21; color: #9aa3af; }
  .window img { width: 100%; }
`;

const png = (data) => `data:image/png;base64,${data.toString("base64")}`;
const window = (shot, dark = false) =>
  `<div class="window ${dark ? "dark" : ""}"><div class="bar"><i></i><i></i><i></i><span>homeassistant.local:8123/asustor</span></div><img src="${png(shot)}" alt="" /></div>`;

// The images: their page, their size, and the screenshots they use.
const IMAGES = {
  hero: {
    width: 1280,
    height: 640,
    page: (shots) => `<style>${CSS}
      .grid {
        position: absolute;
        inset: 0;
        background-image: linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
        background-size: 32px 32px;
        mask-image: radial-gradient(800px 500px at 70% 40%, #000 30%, transparent 75%);
      }
      .text { position: absolute; left: 68px; top: 0; bottom: 0; width: 410px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
      .icon { width: 84px; height: 84px; margin-bottom: 26px; filter: drop-shadow(0 10px 24px rgba(2, 6, 23, 0.45)); }
      h1 { margin: 0; font-size: 60px; line-height: 1; font-weight: 700; letter-spacing: -0.01em; }
      h1 b { color: #22d3ee; font-weight: 400; }
      h2 { margin: 10px 0 0; font-size: 27px; line-height: 1.2; font-weight: 400; color: rgba(255, 255, 255, 0.86); }
      p { margin: 26px 0 0; font-size: 18px; line-height: 1.5; color: rgba(255, 255, 255, 0.74); max-width: 360px; }
      .chips { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 26px; }
      .chips span { padding: 6px 12px 5px; border-radius: 999px; font-size: 13px; font-weight: 600; color: #e0f7fc; background: rgba(255, 255, 255, 0.09); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16); }
      .window { left: 484px; top: 76px; width: 690px; }
      .phone {
        position: absolute;
        left: 1034px;
        top: 170px;
        width: 192px;
        padding: 8px;
        border-radius: 38px;
        background: #0b0f17;
        box-shadow: 0 36px 70px rgba(2, 6, 23, 0.55), 0 10px 24px rgba(2, 6, 23, 0.35), inset 0 0 0 1.5px #2a3242;
      }
      .phone img { width: 100%; border-radius: 30px; }
      </style>
      <div class="grid"></div>
      <div class="text">
        <img class="icon" src="${png(readFileSync(ICON))}" alt="" />
        <h1>Asustor <b>NAS</b></h1>
        <h2>for Home Assistant</h2>
        <p>Health, storage, apps and backups of your ASUSTOR&nbsp;NAS, at&nbsp;a&nbsp;glance.</p>
        <div class="chips"><span>Sidebar panel</span><span>Dashboard card</span><span>20 languages</span></div>
      </div>
      ${window(shots.overview)}
      <div class="phone"><img src="${png(shots.phone)}" alt="" /></div>`,
  },
  panel: {
    width: 1348,
    height: 944,
    page: (shots) => `<style>${CSS}
      .pages { position: absolute; inset: 56px; display: grid; grid-template-columns: 600px 600px; gap: 34px 36px; }
      .pages .window { position: relative; }
      .window .bar { height: 24px; gap: 6px; padding: 0 10px; }
      .window .bar i { width: 9px; height: 9px; }
      .window .bar span { padding: 2px 12px; font-size: 9.5px; transform: translateX(-20px); }
      </style>
      <div class="pages">
        ${window(shots.storage)}${window(shots.drive, true)}${window(shots.hardware, true)}${window(shots.apps)}
      </div>`,
  },
  card: {
    width: 1148,
    height: 781,
    page: (shots) => `<style>${CSS}
      .columns { position: absolute; inset: 56px; display: flex; gap: 36px; align-items: center; }
      .column { display: flex; flex-direction: column; gap: 24px; }
      .column img { width: 500px; border-radius: 12px; box-shadow: 0 28px 56px rgba(2, 6, 23, 0.42), 0 8px 18px rgba(2, 6, 23, 0.22); }
      .dark img { box-shadow: 0 28px 56px rgba(2, 6, 23, 0.5), 0 8px 18px rgba(2, 6, 23, 0.3), 0 0 0 1px rgba(255, 255, 255, 0.1); }
      </style>
      <div class="columns">
        <div class="column"><img src="${png(shots["card-light"])}" alt="" /><img src="${png(shots["bays-light"])}" alt="" /></div>
        <div class="column dark"><img src="${png(shots["card-dark"])}" alt="" /><img src="${png(shots["bays-dark"])}" alt="" /></div>
      </div>`,
  },
};

/** The demo page, served by build.mjs until the images are made. */
async function startDemo() {
  const demo = spawn(process.execPath, [here("build.mjs"), "--demo"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "ignore", "pipe"],
  });
  let errors = "";
  demo.stderr.on("data", (data) => (errors += data));
  for (let tries = 0; demo.exitCode === null; tries++) {
    try {
      if ((await fetch(`${DEMO}/dashboard`)).ok) return demo;
    } catch {
      // Not serving yet.
    }
    if (tries === 100) break;
    await sleep(100);
  }
  demo.kill();
  throw new Error(`The demo page did not start on port ${PORT}; set PORT to another.\n${errors}`);
}

/** Headless Chrome, driven over the DevTools protocol. */
async function startChrome() {
  const path = process.env.CHROME ?? CHROMES.find((candidate) => existsSync(candidate));
  if (!path) throw new Error("Found no Chrome or Chromium: set CHROME to its path.");
  const profile = mkdtempSync(join(tmpdir(), "readme-images-"));
  const chrome = spawn(
    path,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--hide-scrollbars",
      "--disable-gpu",
      "--disable-back-forward-cache",
      "--font-render-hinting=none",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const removeProfile = () => rmSync(profile, { recursive: true, force: true });
  chrome.once("exit", removeProfile);
  let failure;
  chrome.once("error", (error) => (failure = error));
  let socket;
  try {
    // Chrome writes the port it picked into the profile.
    let port;
    for (let tries = 0; !port; tries++) {
      if (failure || tries === 100 || chrome.exitCode !== null) {
        throw new Error(`Chrome did not start: ${path}${failure ? ` (${failure.message})` : ""}`);
      }
      await sleep(100);
      try {
        port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0];
      } catch {
        // Not written yet.
      }
    }
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
  } catch (error) {
    chrome.kill();
    removeProfile();
    throw error;
  }

  let lastId = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++lastId;
      // Should Chrome stop answering, fail rather than wait forever.
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}: Chrome did not answer`));
      }, 30000);
      pending.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const view = ({ width, height, scale, mobile = false }) =>
    send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });

  return {
    send,
    evaluate,
    /** Opens a page and gives it time to load and draw its charts. */
    async open(url, size) {
      await view(size);
      await send("Page.navigate", { url });
      await sleep(2500);
      await evaluate("document.fonts.ready.then(() => true)");
    },
    /** Shows a page made here, once its fonts and images are ready. */
    async show(html, size) {
      await view(size);
      await send("Page.navigate", { url: "about:blank" });
      const { frameTree } = await send("Page.getFrameTree");
      await send("Page.setDocumentContent", { frameId: frameTree.frame.id, html: `<!doctype html>${html}` });
      await evaluate("Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]).then(() => true)");
      await sleep(300);
    },
    /** A PNG of the page, or of a part of it, in CSS pixels. */
    async shot(clip) {
      const params = { format: "png" };
      if (clip) Object.assign(params, { clip: { ...clip, scale: 1 }, captureBeyondViewport: true });
      return Buffer.from((await send("Page.captureScreenshot", params)).data, "base64");
    },
    close() {
      socket.close();
      chrome.kill();
    },
  };
}

mkdirSync(OUT, { recursive: true });
const demo = await startDemo();
let chrome;
try {
  chrome = await startChrome();
  const shots = {};
  for (const [name, [url, size]] of Object.entries(PAGES)) {
    await chrome.open(url, size);
    shots[name] = await chrome.shot();
  }
  for (const [theme, url] of Object.entries(DASHBOARDS)) {
    await chrome.open(url, { width: 1600, height: 1100, scale: 2 });
    // Nothing around the cards, so their round corners sit on any background.
    await chrome.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    const cards = await chrome.evaluate(`(async () => {
      const style = document.createElement("style");
      style.textContent = "html, body, #app, .dashboard, .sections, .section { background: none !important; }";
      document.head.append(style);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [...document.querySelectorAll("asustor-nas-card")].map((card) => {
        const { x, y, width, height } = card.getBoundingClientRect();
        return { x, y, width, height };
      });
    })()`);
    shots[`card-${theme}`] = await chrome.shot(cards[0]);
    shots[`bays-${theme}`] = await chrome.shot(cards[2]);
    await chrome.send("Emulation.setDefaultBackgroundColorOverride");
  }
  for (const [name, image] of Object.entries(IMAGES)) {
    await chrome.show(image.page(shots), { width: image.width, height: image.height, scale: 1.5 });
    writeFileSync(`${OUT}${name}.png`, await chrome.shot());
    console.log(`docs/images/${name}.png`);
  }
} finally {
  chrome?.close();
  demo.kill();
}
