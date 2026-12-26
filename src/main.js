import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  screen,
  shell,
} from "electron";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { scanCocosCategory } from "./shared/cocos-catalog.mjs";
import { parseBitmapFont } from "./shared/bitmap-font.mjs";
import {TRANSLATION_FILES} from "./localization/translation-model.mjs";
import {registerLocalization,localizationResourcePath,translationCachePath} from "./localization/main.js";
import { registerAppUpdater } from "./appUpdater.js";
import started from "electron-squirrel-startup";
import { registerGoogleWorkspaceHandlers, scanDriveCatalog, attachDriveFolderLinks } from "./googleWorkspace.js";

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

const SPINE_ASSET_SCHEME = "spine-asset";
const assetToken = crypto.randomBytes(24).toString("hex");
let assetServer;
let assetBaseUrl;
async function startAssetServer() {
  assetServer = http.createServer(async (request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      if (!url.pathname.startsWith(`/${assetToken}/`)) { response.writeHead(403).end(); return; }
      const modelPrefix=`/${assetToken}/localization-ocr/models/vi-en/`;
      if(url.pathname.startsWith(modelPrefix)) {
        const name=url.pathname.slice(modelPrefix.length);
        if(!TRANSLATION_FILES.includes(name)){response.writeHead(404).end();return;}
        const bytes=await fs.promises.readFile(path.join(translationCachePath(),name));
        response.writeHead(200,{'Content-Type':name.endsWith('.json')?'application/json':'application/octet-stream'});response.end(bytes);return;
      }
      const runtimePrefix=`/${assetToken}/localization-ocr/`;
      if(url.pathname.startsWith(runtimePrefix)) {
        const name=url.pathname.slice(runtimePrefix.length);
        if(!/^(?:worker\.min\.js|ort-wasm-simd-threaded(?:\.jsep)?\.(?:mjs|wasm)|tesseract-core(?:-(?:relaxedsimd|simd))?(?:-lstm)?\.wasm(?:\.js)?|(?:vie|eng)\.traineddata\.gz)$/.test(name)){response.writeHead(403).end();return;}
        const bytes=await fs.promises.readFile(path.join(localizationResourcePath(),'ocr',name));
        response.writeHead(200,{'Content-Type':(/\.m?js$/.test(name))?'application/javascript':name.endsWith('.wasm')?'application/wasm':'application/octet-stream'});response.end(bytes);return;
      }
      let filePath = decodeURIComponent(url.pathname.slice(assetToken.length + 1));
      if (/^\/[A-Za-z]:\//.test(filePath)) filePath = filePath.slice(1);
      if (![".json", ".atlas", ".txt", ".png", ".jpg", ".jpeg", ".webp"].includes(path.extname(filePath).toLowerCase())) { response.writeHead(403).end(); return; }
      const bytes = await fs.promises.readFile(filePath);
      response.writeHead(200, { "Content-Type": contentTypeFor(filePath), "Cache-Control": "no-store" });
      response.end(bytes);
    } catch (error) { response.writeHead(404).end("Asset not found"); }
  });
  await new Promise((resolve, reject) => { assetServer.once("error", reject); assetServer.listen(0, "127.0.0.1", resolve); });
  assetBaseUrl = `http://127.0.0.1:${assetServer.address().port}/${assetToken}`;
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".atlas" || ext === ".txt") return "text/plain; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".m4a") return "audio/mp4";
  return "application/octet-stream";
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: SPINE_ASSET_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      bypassCSP: true,
      stream: true,
    },
  },
]);

const createWindow = () => {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } =
    primaryDisplay.workAreaSize;
  const mainWindow = new BrowserWindow({
    width: screenWidth,
    height: screenHeight,
    minWidth: 900,
    minHeight: 680,
    center: true,
    backgroundColor: "#0e141a",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.maximize();
    mainWindow.show();
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`),
    );
  }
};

function walkJsonFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsonFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(fullPath);
    }
  }

  return files;
}

function walkAtlasFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkAtlasFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".atlas")) {
      files.push(fullPath);
    }
  }

  return files;
}


function directoryEntries(folderPath) {
  return fs.readdirSync(folderPath, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
}

function stripProjectPrefix(name) {
  return String(name).replace(/^\d+_/, "");
}

function isCatalogImage(entry) {
  return entry.isFile() && /\.(png|jpe?g|webp|gif|bmp)$/i.test(entry.name);
}

function scanLocalCatalog(rootPath, options = {}) {
  if (options.separateSources) {
    const tabs = [];
    const names = [];
    for (const [enabled, folder, source] of [[options.useAnimation, options.animationPath, "animation"], [options.useUi, options.uiPath, "ui"]]) {
      if (!enabled) continue;
      if (!folder || !fs.statSync(folder).isDirectory()) throw new Error(`Chọn folder ${source === "ui" ? "UI" : "Animation"} hợp lệ.`);
      const name = path.basename(folder);
      const part = scanLocalCatalog(path.dirname(folder), { animationFolder: source === "animation" ? name : "__disabled__", uiFolder: source === "ui" ? name : "__disabled__" });
      tabs.push(...part.tabs); names.push(name);
    }
    if (!names.length) throw new Error("Tick ít nhất một nguồn Animation hoặc UI.");
    if (new Set(tabs.map((tab) => safeCatalogTitle(tab.title))).size !== tabs.length) throw new Error("Hai nguồn có tên tab trùng nhau. Hãy scan riêng từng nguồn.");
    return { rootPath: "", rootName: names.join(" / "), tabs };
  }
  if (!rootPath || !fs.existsSync(rootPath) || !fs.statSync(rootPath).isDirectory()) {
    throw new Error("Folder local không hợp lệ.");
  }
  const roots = directoryEntries(rootPath).filter((entry) => entry.isDirectory());
  const animationName = String(options.animationFolder || "_Animation").trim();
  const uiName = String(options.uiFolder || "_UI_EN").trim();
  const findFolder = (name) => roots.find((entry) => entry.name.toLowerCase() === name.toLowerCase()) || roots.find((entry) => entry.name.toLowerCase().endsWith(name.toLowerCase()));
  const animation = findFolder(animationName);
  const ui = findFolder(uiName);
  if (!animation && !ui) throw new Error(`Không tìm thấy folder Animation (${animationName}) hoặc UI (${uiName}) trong folder gốc.`);
  if (animation && ui && animation.name === ui.name) throw new Error("Folder Animation và UI phải khác nhau.");
  const tabs = [];
  if (animation) {
    const animationPath = path.join(rootPath, animation.name);
    for (const category of directoryEntries(animationPath).filter((entry) => entry.isDirectory())) {
      const categoryPath = path.join(animationPath, category.name);
      if (/(?:^|_)cocos$/i.test(category.name)) {
        tabs.push({ title:stripProjectPrefix(category.name), source:"animation", sourceName:category.name, assetType:"cocos", items:scanCocosCategory(categoryPath) });
        continue;
      }
      const items = directoryEntries(categoryPath)
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => {
          const folder = path.join(categoryPath, entry.name);
          const files = directoryEntries(folder);
          const pngPaths = files.filter((file) => file.isFile() && /\.png$/i.test(file.name)).map((file) => path.join(folder, file.name));
          const spines = files.filter((file) => file.isFile() && /\.json$/i.test(file.name)).flatMap((file) => {
            try {
              const data = JSON.parse(fs.readFileSync(path.join(folder, file.name), "utf8"));
              if (!data.skeleton || !data.animations) return [];
              return [{ name: file.name.replace(/\.json$/i, ""), animations: Object.keys(data.animations), skinCount: readSkinNames(data.skins).filter((name) => name !== "default").length }];
            } catch { return []; }
          });
          if (!spines.length) return [];
          const description = spines.map((spine) => `File ${spine.name} có ${spine.animations.length} anim:\n${spine.animations.map((name) => `- ${name}`).join("\n")}\nSố skin: ${spine.skinCount}`).join("\n\n");
          return [{ name: entry.name, kind:"spine", group:entry.name, localPath:folder, pngPaths, spines, description }];
        });
      tabs.push({ title: stripProjectPrefix(category.name), source: "animation", sourceName: category.name, items });
    }
  }
  if (ui) {
    const uiPath = path.join(rootPath, ui.name);
    for (const category of directoryEntries(uiPath).filter((entry) => entry.isDirectory())) {
      const categoryPath = path.join(uiPath, category.name);
      const children = directoryEntries(categoryPath);
      const items = children.filter(isCatalogImage).map((entry) => ({ name: entry.name, kind: "image", group: "", localPath: path.join(categoryPath, entry.name) }));
      for (const group of children.filter((entry) => entry.isDirectory())) {
        const groupPath = path.join(categoryPath, group.name);
        items.push(...directoryEntries(groupPath).filter(isCatalogImage).map((entry) => ({ name: entry.name, kind: "image", group: group.name, localPath: path.join(groupPath, entry.name) })));
      }
      for (const item of items) {
        const folder = path.dirname(item.localPath);
        const stem = path.parse(item.name).name.toLowerCase();
        const fonts = directoryEntries(folder).filter((entry) => entry.isFile() && /\.fnt$/i.test(entry.name));
        const matchingFonts = fonts.filter((entry) => {
          if (path.parse(entry.name).name.toLowerCase() === stem) return true;
          const fontPath = path.join(folder, entry.name);
          if (fs.statSync(fontPath).size > 2 * 1024 * 1024) return false;
          const content = fs.readFileSync(fontPath, "utf8");
          return Array.from(content.matchAll(/\bfile\s*=\s*["']([^"']+)["']/gi))
            .some((match) => path.basename(match[1]).toLowerCase() === item.name.toLowerCase());
        });
        if (matchingFonts.length) {
          item.type = "Bitmap Font";
          item.fileNames = [...matchingFonts.map((entry) => entry.name).sort(), item.name];
        }
      }
      const allStatic = stripProjectPrefix(category.name).toLowerCase() === "bigwin-jpwin-totalwin";
      const views = allStatic ? [] : items.filter((item) => !item.type && /(?:^|[_\- ])view(?:[_\- .]|$)/i.test(item.name));
      const grouped = [], states = new Map();
      for (const item of items.filter((item) => !views.includes(item))) {
        const match = item.name.match(/^(.*?)[_\- ](active|normal|pressed|hover|disable|disabled)\.(png|jpe?g|webp)$/i);
        if (allStatic || !match || item.type === "Bitmap Font") { grouped.push(item); continue; }
        const key = `${item.group}\n${match[1]}`.toLowerCase();
        if (!states.has(key)) {
          const group = { ...item, name: match[1], previewPaths: [], fileNames: [] };
          states.set(key, group); grouped.push(group);
        }
        const group = states.get(key);
        group.previewPaths.push(item.localPath); group.fileNames.push(item.name);
      }
      const stateOrder = { active: 0, normal: 1, pressed: 2, hover: 3, disable: 4, disabled: 4 };
      for (const group of states.values()) {
        const ordered = group.fileNames.map((name, index) => ({ name, filePath: group.previewPaths[index], state: name.match(/[_\- ](active|normal|pressed|hover|disable|disabled)\.[^.]+$/i)?.[1].toLowerCase() }));
        ordered.sort((a, b) => stateOrder[a.state] - stateOrder[b.state] || a.name.localeCompare(b.name));
        group.fileNames = ordered.map((item) => item.name);
        group.localPath = ordered[0].filePath;
        // Only the active/normal state is displayed; filenames still list all states.
        delete group.previewPaths;
      }
      tabs.push({ title: stripProjectPrefix(category.name), source: "ui", sourceName: category.name, items: grouped, views });
    }
  }
  const rootName = animation?.name.replace(/_Animation$/i, "") || ui?.name.replace(/_UI_EN$/i, "") || path.basename(rootPath);
  return { rootPath, rootName, tabs };
}

function safeCatalogTitle(title) { return String(title).replace(/[\\/?*\[\]:]/g, "-").slice(0, 100); }

function namingSuggestion(name, keepExtension = false, animation = false) {
  const extension = keepExtension ? path.extname(name) : "";
  const stem = extension ? name.slice(0, -extension.length) : name;
  const clean = stem
    .trim()
    .replace(/\s+/g, "");
  return `${animation ? clean.replace(/\+/g, "_plus").replace(/-/g, "_minus").replace(/^_+/, "") : clean}${extension}`;
}

function namingReasons(name, animation = false) {
  const reasons = [];
  if (name !== name.trim()) reasons.push("Dư khoảng trắng đầu/cuối");
  if (/\s/.test(name)) reasons.push("Có khoảng trắng");
  if (animation && /^[^\p{L}\p{N}_\s]/u.test(name)) reasons.push("Tên animation bắt đầu bằng ký tự đặc biệt, không tương thích config");
  return reasons;
}

function scanNamingIssues(sourceDir) {
  const issues = [];
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (/\.meta$/i.test(entry.name.trim())) continue;
      const fullPath = path.join(dir, entry.name);
      const reasons = namingReasons(entry.name);
      if (reasons.length) issues.push({ type: entry.isDirectory() ? "Folder" : "File", name: entry.name, relativePath: path.relative(sourceDir, fullPath), reasons, folderPath: entry.isDirectory() ? fullPath : dir });
      if (entry.isDirectory()) visit(fullPath);
      if (entry.isFile() && entry.name.toLowerCase().endsWith(".json")) {
        try {
          const data = JSON.parse(fs.readFileSync(fullPath, "utf8"));
          if (!data?.skeleton || !data?.animations) continue;
          for (const animation of Object.keys(data.animations)) {
            const animationReasons = namingReasons(animation, true);
            if (animationReasons.length) issues.push({ type: "Animation", name: animation, relativePath: `${path.relative(sourceDir, fullPath)} → ${animation}`, reasons: animationReasons, folderPath: dir });
          }
        } catch { /* Ignore non-Spine or invalid JSON here. */ }
      }
    }
  };
  visit(sourceDir);
  return issues;
}

function readAtlasPngs(atlasPath) {
  if (!fs.existsSync(atlasPath)) {
    return [];
  }

  const lines = fs.readFileSync(atlasPath, "utf8").split(/\r?\n/);
  return lines
    .filter((line) => line.trim().endsWith(".png"))
    .map((line) => line.trim());
}

function resolveAtlasTexturePaths(atlasPath) {
  const atlasDir = path.dirname(atlasPath);
  return readAtlasPngs(atlasPath).map((name) => path.resolve(atlasDir, name));
}

function atlasTexturesExist(atlasPath) {
  const texturePaths = resolveAtlasTexturePaths(atlasPath);
  return (
    texturePaths.length > 0 &&
    texturePaths.every((texturePath) => fs.existsSync(texturePath))
  );
}

function readSkinNames(rawSkins) {
  if (Array.isArray(rawSkins)) {
    return rawSkins
      .map((skin) => (skin && typeof skin === "object" ? skin.name : ""))
      .filter(Boolean);
  }

  if (rawSkins && typeof rawSkins === "object") {
    return Object.keys(rawSkins);
  }

  return [];
}

function animationDuration(animation) {
  let maxTime = 0;
  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Number.isFinite(value.time)) maxTime = Math.max(maxTime, value.time);
    Object.values(value).forEach(visit);
  };
  visit(animation);
  return maxTime;
}

function normalizeBaseName(filePath) {
  return path.basename(filePath, path.extname(filePath)).toLowerCase();
}

function resolveAtlasPath(jsonPath, atlasCandidatesByDir) {
  const dir = path.dirname(jsonPath);
  const jsonBase = normalizeBaseName(jsonPath);
  const directAtlasPath = path.join(
    dir,
    `${path.basename(jsonPath, ".json")}.atlas`,
  );

  if (fs.existsSync(directAtlasPath)) {
    return atlasTexturesExist(directAtlasPath) ? directAtlasPath : "";
  }

  const candidates = atlasCandidatesByDir.get(dir) ?? [];
  if (candidates.length === 0) {
    return "";
  }

  const validCandidates = candidates.filter((atlasPath) =>
    atlasTexturesExist(atlasPath),
  );
  if (validCandidates.length === 0) {
    return "";
  }

  const exactCandidate = validCandidates.find(
    (atlasPath) => normalizeBaseName(atlasPath) === jsonBase,
  );
  if (exactCandidate) {
    return exactCandidate;
  }

  const looseCandidate = validCandidates.find((atlasPath) => {
    const atlasBase = normalizeBaseName(atlasPath);
    return atlasBase.includes(jsonBase) || jsonBase.includes(atlasBase);
  });
  if (looseCandidate) {
    return looseCandidate;
  }

  if (validCandidates.length === 1) {
    return validCandidates[0];
  }

  return "";
}

function scanSpineFolder(sourceDir) {
  const jsonFiles = walkJsonFiles(sourceDir);
  const atlasFiles = walkAtlasFiles(sourceDir);
  const atlasCandidatesByDir = new Map();
  const results = [];

  for (const atlasPath of atlasFiles) {
    const dir = path.dirname(atlasPath);
    const existing = atlasCandidatesByDir.get(dir) ?? [];
    existing.push(atlasPath);
    atlasCandidatesByDir.set(dir, existing);
  }

  for (const filePath of jsonFiles) {
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
      continue;
    }

    if (!parsed?.skeleton || !parsed?.bones || !parsed?.slots) {
      continue;
    }

    const dir = path.dirname(filePath);
    const atlasPath = resolveAtlasPath(filePath, atlasCandidatesByDir);
    if (!atlasPath || !fs.existsSync(atlasPath)) {
      continue;
    }

    const slots = Array.isArray(parsed.slots) ? parsed.slots : [];
    const slotsWithAttachment = slots.filter((slot) => slot?.attachment).length;
    const usesAdditiveBlend = slots.some((slot) => slot?.blend === "additive");
    const pngNames = readAtlasPngs(atlasPath);
    const pngPaths = resolveAtlasTexturePaths(atlasPath);
    const atlasPages = Math.max(pngNames.length, 1);
    const estDrawcall = Math.max(
      atlasPages,
      Math.ceil(slotsWithAttachment / 8),
    );
    const animations =
      parsed.animations && typeof parsed.animations === "object"
        ? Object.keys(parsed.animations)
        : [];
    const animationDetails = animations.map((name) => ({
      name,
      duration: animationDuration(parsed.animations[name]),
    }));
    const skins = readSkinNames(parsed.skins);

    results.push({
      id: `${filePath}:${atlasPath}`,
      fileName: path.basename(filePath),
      relativeName: path.relative(sourceDir, filePath),
      jsonPath: filePath,
      atlasPath,
      pngPaths,
      version:
        typeof parsed.skeleton?.spine === "string"
          ? parsed.skeleton.spine
          : "unknown",
      slots: slotsWithAttachment,
      usesAdditiveBlend,
      atlasPages,
      estDrawcall,
      animations,
      animationDetails,
      skins,
    });
  }

  return results;
}

async function writeFileReplacing(filePath, buffer) {
  const attempts = 3;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await fs.promises.writeFile(filePath, buffer);
      return;
    } catch (error) {
      const isLocked =
        error.code === "EBUSY" ||
        error.code === "EPERM" ||
        error.code === "EACCES";
      if (!isLocked || attempt === attempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 150 * attempt));
    }
  }
}


async function saveBatchGifs(outputDir, files) {
  const writtenFiles = [];
  for (const file of files) {
    if (!file?.fileName || !file?.dataBase64) continue;
    const safeName = path
      .basename(file.fileName)
      .replace(/[^A-Za-z0-9._-]+/g, "_");
    const gifPath = path.join(
      outputDir,
      safeName.toLowerCase().endsWith(".gif") ? safeName : `${safeName}.gif`,
    );
    await writeFileReplacing(gifPath, Buffer.from(file.dataBase64, "base64"));
    writtenFiles.push(gifPath);
  }
  return writtenFiles;
}

async function validateScanFolder(folder, mode) {
  if (typeof folder !== "string" || !folder.trim()) throw new Error("Hãy chọn folder asset trước khi Scan.");
  if (/^[a-z]+:\/\//i.test(folder)) throw new Error("Đây là link web. Hãy chọn đường dẫn folder trên máy bằng Browse.");
  const resolved = await fs.promises.realpath(folder).catch(() => { throw new Error("Folder không tồn tại hoặc không có quyền truy cập."); });
  if (!(await fs.promises.stat(resolved)).isDirectory()) throw new Error("Đường dẫn phải là folder, không phải file.");
  const broad = [path.parse(resolved).root, app.getPath("home"), app.getPath("documents"), app.getPath("desktop")];
  if (broad.includes(resolved)) throw new Error("Folder đang chọn quá tổng quát. Hãy chọn folder asset của một game hoặc một nhóm Spine cụ thể.");
  const started = Date.now();
  let entries = 0, folders = 0, jsonBytes = 0, gifBytes = 0;
  const stop = () => { throw new Error("Folder quá lớn hoặc có quá nhiều thư mục con nên đã dừng Scan để tránh treo app. Hãy chọn folder asset nhỏ hơn, không chọn toàn bộ project hoặc nhiều game cùng lúc."); };
  async function inspect(dir, depth) {
    if (depth > 24 || ++folders > 1500 || Date.now() - started > 10000) stop();
    const handle = await fs.promises.opendir(dir);
    for await (const entry of handle) {
      if (++entries > 8000 || Date.now() - started > 10000) stop();
      const full = path.join(dir, entry.name);
      // The actual scanners do not follow symlinks either.
      if (entry.isDirectory()) await inspect(full, depth + 1);
      else if (entry.isFile() && /\.json$/i.test(entry.name) && mode !== "gif") {
        const size = (await fs.promises.stat(full)).size;
        jsonBytes += size;
        if (size > 20 * 1024 * 1024 || jsonBytes > 100 * 1024 * 1024) stop();
      } else if (entry.isFile() && /\.gif$/i.test(entry.name) && mode === "gif") {
        gifBytes += (await fs.promises.stat(full)).size;
        if (gifBytes > 100 * 1024 * 1024) stop();
      }
    }
  }
  await inspect(resolved, 0);
}

function registerIpcHandlers() {
  registerLocalization(()=>assetBaseUrl+"/localization-ocr");
  registerAppUpdater();
  let bitmapFontCandidates = new Set();
  ipcMain.handle("select-bitmap-font-folder", async () => {
    try {
      const chosen = await dialog.showOpenDialog({title:"Chọn folder BitmapFonts",properties:["openDirectory"]});
      if(chosen.canceled || !chosen.filePaths[0]) return {cancelled:true};
      const folder = await fs.promises.realpath(chosen.filePaths[0]);
      const fonts=[];let count=0;
      for await (const entry of await fs.promises.opendir(folder)) {
        if(++count>10000) throw new Error("Folder quá lớn. Chọn riêng folder BitmapFonts nhé.");
        if(entry.isFile() && /\.fnt$/i.test(entry.name)) fonts.push({name:entry.name,path:path.join(folder,entry.name)});
        if(fonts.length>500) throw new Error("Folder có quá nhiều font (tối đa 500 file).");
      }
      if(!fonts.length) throw new Error("Không có file .fnt trong folder này. Chọn folder BitmapFonts chứa trực tiếp các font nhé.");
      fonts.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
      bitmapFontCandidates = new Set(fonts.map(font=>font.path));
      return {ok:true,folder,fonts};
    } catch(error) {return {ok:false,error:error.message};}
  });
  ipcMain.handle("load-bitmap-font", async (_event, selectedPath) => {
    try {
      let fontPath = selectedPath;
      if(fontPath) {
        if(!bitmapFontCandidates.has(fontPath)) throw new Error("Chọn font từ folder đã mở.");
      } else {
        const chosen = await dialog.showOpenDialog({title:"Chọn bitmap font",properties:["openFile"],filters:[{name:"Bitmap Font",extensions:["fnt"]}]});
        if (chosen.canceled || !chosen.filePaths[0]) return {cancelled:true};
        fontPath = chosen.filePaths[0];
      }
      if ((await fs.promises.stat(fontPath)).size > 4*1024*1024) throw new Error("File FNT quá lớn (tối đa 4 MB).");
      const font = parseBitmapFont(await fs.promises.readFile(fontPath,"utf8"));
      const folder = await fs.promises.realpath(path.dirname(fontPath));
      let total=0;
      for (const page of font.pages) {
        if (path.isAbsolute(page.file) || page.file.includes("\\") || page.file.split("/").includes("..")) throw new Error("Đường dẫn texture không hợp lệ.");
        const texture = await fs.promises.realpath(path.join(folder,page.file)).catch(()=>{throw new Error(`Không tìm thấy texture ${page.file}. Đặt PNG cùng folder với FNT.`);});
        const relative=path.relative(folder,texture);
        if(relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("Texture phải nằm trong folder font.");
        const extension=path.extname(texture).toLowerCase(),mime={".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp"}[extension];
        if(!mime) throw new Error("Texture cần là PNG, JPG hoặc WebP.");
        const size=(await fs.promises.stat(texture)).size;
        if(size>20*1024*1024 || (total+=size)>64*1024*1024) throw new Error("Texture quá lớn (tối đa 20 MB/file và 64 MB/font).");
        page.dataUrl=`data:${mime};base64,${(await fs.promises.readFile(texture)).toString("base64")}`;
      }
      font.fileName=path.basename(fontPath);
      return {ok:true,font};
    } catch(error) {return {ok:false,error:error.message};}
  });
  ipcMain.handle("scan-upload-gifs", async (_event, folder) => {
    try {
      await validateScanFolder(folder, "gif");
      const files = [];
      async function visit(dir) {
        for (const entry of directoryEntries(dir)) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) await visit(full);
          else if (entry.isFile() && /\.gif$/i.test(entry.name)) {
            const bytes = await fs.promises.readFile(full);
            files.push({ name: entry.name, size: bytes.length, type: "image/gif", dataBase64: bytes.toString("base64") });
          }
        }
      }
      await visit(folder);
      return { ok: true, files };
    } catch (error) { return { ok: false, error: error.message }; }
  });
  ipcMain.handle("asset-base-url", () => assetBaseUrl);
  ipcMain.handle("open-sheet-link", async (_event, url) => {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "docs.google.com" || !parsed.pathname.startsWith("/spreadsheets/")) return;
    await shell.openExternal(parsed.href);
  });
  registerGoogleWorkspaceHandlers(ipcMain);
  ipcMain.handle("select-folder", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ["openDirectory"],
      title: "Select Spine Animation Folder",
    });

    if (canceled || !filePaths.length) {
      return "";
    }

    return filePaths[0];
  });
  ipcMain.handle("scan-local-catalog", async (_event, rootPath, options) => {
    const startedAt = Date.now();
    const report = (message) => { if (!_event.sender.isDestroyed()) _event.sender.send("catalog-scan-progress", `${message} · ${Math.floor((Date.now() - startedAt) / 1000)}s`); };
    try {
      if (options?.separateSources) {
        if (options.hybrid) {
          const tabs = [], names = [];
          for (const [enabled, local, drive, source] of [[options.useAnimation, options.animationPath, options.animationDrive, "animation"], [options.useUi, options.uiPath, options.uiDrive, "ui"]]) {
            if (!enabled) continue;
            report(`Đang kiểm tra folder local ${source === "ui" ? "UI" : "Animation"}`);
            if (!drive?.trim()) throw new Error(`Nhập link Drive cho ${source}.`);
            await validateScanFolder(local, "catalog");
            report(`Đang scan asset local · ${source === "ui" ? "UI" : "Animation"}`);
            const localCatalog = scanLocalCatalog("", { separateSources: true, useAnimation: source === "animation", useUi: source === "ui", animationPath: local, uiPath: local });
            await attachDriveFolderLinks(drive, localCatalog, report);
            tabs.push(...localCatalog.tabs);
            names.push(path.basename(local));
          }
          if (!names.length) throw new Error("Tick ít nhất một phần Animation hoặc UI.");
          if (new Set(tabs.map((tab) => safeCatalogTitle(tab.title))).size !== tabs.length) throw new Error("Các nguồn có tên tab trùng nhau.");
          return { ok: true, tabs, rootName: names.join(" / ") };
        }
        if (options.animationMode === "drive" || options.uiMode === "drive") {
          const tabs = [], names = [];
          for (const [enabled, folder, mode, source] of [[options.useAnimation,options.animationPath,options.animationMode,"animation"],[options.useUi,options.uiPath,options.uiMode,"ui"]]) {
            if (!enabled) continue;
            let part;
            if (mode === "drive") part = await scanDriveCatalog(folder,source);
            else { await validateScanFolder(folder,"catalog"); part = scanLocalCatalog("", { separateSources:true, useAnimation:source === "animation",useUi:source === "ui",animationPath:folder,uiPath:folder }); }
            tabs.push(...part.tabs); names.push(part.rootName);
          }
          if (new Set(tabs.map((tab) => safeCatalogTitle(tab.title))).size !== tabs.length) throw new Error("Các nguồn có tên tab trùng nhau. Hãy Scan riêng.");
          return { ok:true, tabs, rootName:names.join(" / ") };
        }
        if (options.useAnimation) await validateScanFolder(options.animationPath, "catalog");
        if (options.useUi) await validateScanFolder(options.uiPath, "catalog");
      } else await validateScanFolder(rootPath, "catalog");
      return { ok: true, ...scanLocalCatalog(rootPath, options) };
    }
    catch (error) { return { ok: false, error: error.message || String(error) }; }
  });


  ipcMain.handle("select-export-folder", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      properties: ["openDirectory", "createDirectory"],
      title: "Select PNG Export Folder",
    });

    if (canceled || !filePaths.length) {
      return "";
    }

    return filePaths[0];
  });

  ipcMain.handle("scan-spine-folder", async (_event, sourceDir) => {
    try {
      await validateScanFolder(sourceDir, "spine");
      if (!sourceDir || !fs.existsSync(sourceDir)) {
        return {
          files: [],
          error: "Folder không tồn tại hoặc không thể truy cập.",
        };
      }

      return {
        files: scanSpineFolder(sourceDir),
        error: "",
      };
    } catch (error) {
      return {
        files: [],
        error:
          error instanceof Error ? error.message : "Không thể scan folder.",
      };
    }
  });

  ipcMain.handle("scan-naming-issues", async (_event, sourceDir) => {
    try {
      await validateScanFolder(sourceDir, "naming");
      if (!sourceDir || !fs.existsSync(sourceDir)) return { issues: [], error: "Folder không tồn tại hoặc không thể truy cập." };
      return { issues: scanNamingIssues(sourceDir), error: "" };
    } catch (error) {
      return { issues: [], error: error instanceof Error ? error.message : "Không thể kiểm tra naming." };
    }
  });


  ipcMain.handle("save-batch-gifs", async (_event, payload) => {
    try {
      const outputDir = payload?.outputDir;
      const files = Array.isArray(payload?.files) ? payload.files : [];
      if (!outputDir || !fs.existsSync(outputDir)) {
        return {
          ok: false,
          writtenFiles: [],
          error: "Folder export không tồn tại hoặc không thể truy cập.",
        };
      }
      const writtenFiles = await saveBatchGifs(outputDir, files);
      return { ok: true, writtenFiles, error: "" };
    } catch (error) {
      return {
        ok: false,
        writtenFiles: [],
        error: error instanceof Error ? error.message : "Không thể lưu GIF.",
      };
    }
  });

  ipcMain.handle("open-folder", async (_event, folderPath) => {
    if (!folderPath || !fs.existsSync(folderPath)) {
      return { ok: false, error: "Folder không tồn tại." };
    }

    const error = await shell.openPath(folderPath);
    return { ok: !error, error };
  });
}

function installSpineAssetProtocol() {
  protocol.handle(SPINE_ASSET_SCHEME, async (request) => {
    console.log("[spine-asset]", request.url);
    const corsHeaders = { "Access-Control-Allow-Origin": "*" };
    try {
      const url = new URL(request.url);
      let filePath = decodeURIComponent(url.pathname);

      // Windows custom protocol URLs come through as /C:/path/to/file.
      // Strip the leading slash so fs can resolve the drive letter path.
      if (/^\/[A-Za-z]:\//.test(filePath)) {
        filePath = filePath.slice(1);
      }

      // Electron's network stack handles local file streaming and MIME types.
      // Pass through its response instead of constructing a Node Response body.
      const response = await net.fetch(pathToFileURL(filePath).href);
      return new Response(response.body, {
        status: response.status,
        headers: { ...corsHeaders, "Content-Type": contentTypeFor(filePath), "Cache-Control": "no-cache" },
      });
    } catch (error) {
      console.error("[spine-asset] Failed:", request.url, error);
      return new Response("Not found", {
        status: 404,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/plain; charset=utf-8",
        },
      });
    }
  });
}

app.whenReady().then(async () => {
  await startAssetServer();
  registerIpcHandlers();
  installSpineAssetProtocol();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
app.on("will-quit", () => assetServer?.close());
