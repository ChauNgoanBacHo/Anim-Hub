import { app, nativeImage, safeStorage, shell } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import {workspaceDomains, workspaceUserAllowed, ownershipDomainsAllowed} from "./shared/workspace-domains.mjs";

const CLIENT_ID = __GOOGLE_OAUTH_CLIENT_ID__;
const CLIENT_SECRET = __GOOGLE_OAUTH_CLIENT_SECRET__;
const WORKSPACE_DOMAIN = __GOOGLE_WORKSPACE_DOMAIN__;
const ALLOWED_DOMAINS = workspaceDomains(WORKSPACE_DOMAIN);
const CLOSURE_SHEET_URL = __CLOSURE_SHEET_URL__;
const SCRIPT_DEPLOYMENT_ID = __APPS_SCRIPT_DEPLOYMENT_ID__;
const QUEUE_SHEET = "_ClosureUploadQueue";
const NOTES_SHEET_URL = __ANIMATION_NOTES_SHEET_URL__;
const QUEUE_CHUNK_SIZE = 35_000;
const clientConfigured = () =>
  /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(CLIENT_ID) &&
  !/^(test|your-|example)/i.test(CLIENT_ID);
const SCOPES = [
  "https://www.googleapis.com/auth/drive",
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/spreadsheets",
];

const storePath = () => path.join(app.getPath("userData"), "google-workspace.json");
function readStore() {
  try { return JSON.parse(fs.readFileSync(storePath(), "utf8")); } catch { return {}; }
}
function writeStore(value) {
  fs.mkdirSync(path.dirname(storePath()), { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(value, null, 2), "utf8");
}
function encrypt(value) {
  const raw = JSON.stringify(value);
  return safeStorage.isEncryptionAvailable()
    ? { encrypted: true, value: safeStorage.encryptString(raw).toString("base64") }
    : { encrypted: false, value: Buffer.from(raw).toString("base64") };
}
function decrypt(record) {
  if (!record?.value) return null;
  try {
    const bytes = Buffer.from(record.value, "base64");
    return JSON.parse(record.encrypted ? safeStorage.decryptString(bytes) : bytes.toString("utf8"));
  } catch { return null; }
}
function base64Url(value) { return Buffer.from(value).toString("base64url"); }
async function json(url, options = {}) {
  const response = await fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(60000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google API ${response.status}: ${body?.error?.message || body?.error_description || response.statusText}`);
  return body;
}
async function accessToken() {
  const store = readStore();
  const tokens = decrypt(store.tokens);
  if (!tokens) throw new Error("Chưa đăng nhập Google Workspace.");
  if (tokens.access_token && Number(tokens.expires_at) > Date.now() + 60_000) return tokens.access_token;
  if (!tokens.refresh_token) throw new Error("Phiên Google đã hết hạn. Vui lòng đăng nhập lại.");
  const refreshed = await json("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...(CLIENT_SECRET ? { client_secret: CLIENT_SECRET } : {}), refresh_token: tokens.refresh_token, grant_type: "refresh_token" }),
  });
  const next = { ...tokens, ...refreshed, expires_at: Date.now() + Number(refreshed.expires_in || 3600) * 1000 };
  writeStore({ ...store, tokens: encrypt(next) });
  return next.access_token;
}
async function userInfo(token) {
  return json("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token}` } });
}
async function status() {
  const store = readStore();
  const result = {
    configured: clientConfigured(),
    domain: ALLOWED_DOMAINS.join(", "),
    signedIn: false,
    user: store.user || null,
    workspace: {
      notesSheetUrl: NOTES_SHEET_URL,
      sheetUrl: CLOSURE_SHEET_URL,
      personalSheetConfigured: Boolean(SCRIPT_DEPLOYMENT_ID),
    },
  };
  if (!store.tokens) return result;
  try {
    const token = await accessToken();
    const user = await userInfo(token);
    if (!workspaceUserAllowed(user, ALLOWED_DOMAINS)) return { ...result, user:null };
    writeStore({ ...readStore(), user });
    return { ...result, signedIn: true, user };
  } catch { return result; }
}
async function signIn() {
  if (!clientConfigured()) throw new Error("Bản build chưa có Google Desktop OAuth Client ID hợp lệ.");
  const verifier = base64Url(crypto.randomBytes(48));
  const challenge = base64Url(crypto.createHash("sha256").update(verifier).digest());
  const oauthState = base64Url(crypto.randomBytes(24));
  const tokens = await new Promise((resolve, reject) => {
    let timer;
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url, "http://127.0.0.1");
        if (url.pathname !== "/oauth/callback") return;
        if (url.searchParams.get("state") !== oauthState) throw new Error("OAuth state không hợp lệ.");
        if (url.searchParams.get("error")) throw new Error(`Google OAuth: ${url.searchParams.get("error")}`);
        const redirectUri = `http://127.0.0.1:${server.address().port}/oauth/callback`;
        const result = await json("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: CLIENT_ID, ...(CLIENT_SECRET ? { client_secret: CLIENT_SECRET } : {}), code: url.searchParams.get("code") || "", code_verifier: verifier, redirect_uri: redirectUri, grant_type: "authorization_code" }),
        });
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end("<h2>Đăng nhập thành công.</h2><p>Có thể đóng tab và quay lại xóm.</p>");
        clearTimeout(timer);
        resolve({ ...result, expires_at: Date.now() + Number(result.expires_in || 3600) * 1000 });
      } catch (error) {
        response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        response.end(error.message || "OAuth failed");
        reject(error);
      } finally { server.close(); }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const redirectUri = `http://127.0.0.1:${server.address().port}/oauth/callback`;
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.search = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent", state: oauthState, code_challenge: challenge, code_challenge_method: "S256", ...(ALLOWED_DOMAINS.length === 1 ? { hd: ALLOWED_DOMAINS[0] } : {}) });
      shell.openExternal(auth.toString());
    });
    timer = setTimeout(() => { server.close(); reject(new Error("Google OAuth timeout.")); }, 180_000);
  });
  const user = await userInfo(tokens.access_token);
  if (!workspaceUserAllowed(user, ALLOWED_DOMAINS)) {
    throw new Error(`Chỉ chấp nhận tài khoản Google Workspace đã xác minh: ${ALLOWED_DOMAINS.map(domain => `@${domain}`).join(', ')}.`);
  }
  writeStore({ tokens: encrypt(tokens), user });
  return { signedIn: true, user };
}
function idFrom(value, type) {
  const text = String(value || "").trim();
  const pattern = type === "sheet" ? /\/spreadsheets\/d\/([\w-]+)/ : /\/folders\/([\w-]+)/;
  return text.match(pattern)?.[1] || (/^[\w-]{15,}$/.test(text) ? text : "");
}
function safeSheetTitle(title) { return String(title).replace(/[\\/?*\[\]:]/g, "-").slice(0, 100) || "Sheet"; }
function quoted(title) { return `'${safeSheetTitle(title).replaceAll("'", "''")}'`; }
export async function attachDriveFolderLinks(folderUrl, catalog, onProgress = () => {}) {
  const rootId = idFrom(folderUrl, "folder");
  if (!rootId) throw new Error("Link folder Drive không hợp lệ.");
  const token = await accessToken();
  const headers = { Authorization:`Bearer ${token}` };
  async function folders(parentId) {
    const result = []; let pageToken = "";
    do {
      const params = new URLSearchParams({ q:`'${parentId}' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'`, fields:"nextPageToken,files(id,name)", pageSize:"1000", supportsAllDrives:"true", includeItemsFromAllDrives:"true" });
      if (pageToken) params.set("pageToken", pageToken);
      const page = await json(`https://www.googleapis.com/drive/v3/files?${params}`, { headers });
      result.push(...page.files || []); pageToken = page.nextPageToken || "";
    } while (pageToken);
    return result;
  }
  const categories = await folders(rootId);
  for (const tab of catalog.tabs) {
    onProgress(`Đang lấy link folder Drive · ${tab.sourceName}`);
    const category = categories.find((f) => f.name.toLowerCase() === tab.sourceName.toLowerCase());
    if (!category) throw new Error(`Không tìm thấy folder Drive ${tab.sourceName}. Kiểm tra link nguồn và tên folder local/Drive.`);
    const groups = await folders(category.id);
    for (const item of [...tab.items, ...tab.views || []]) {
      const folder = item.group ? groups.find((f) => f.name.toLowerCase() === item.group.toLowerCase()) : category;
      if (!folder) throw new Error(`Không tìm thấy folder Drive ${tab.sourceName}/${item.group}.`);
      item.driveFolderName = folder.name;
      item.driveFolderUrl = `https://drive.google.com/drive/folders/${folder.id}`;
    }
  }
  return catalog;
}

export async function scanDriveCatalog(folderUrl, source, onProgress = () => {}) {
  const rootId = idFrom(folderUrl, "folder");
  if (!rootId) throw new Error("Link folder Drive không hợp lệ.");
  const token = await accessToken();
  const headers = { Authorization: `Bearer ${token}` };
  async function children(id) {
    const files = []; let pageToken = "";
    do {
      const query = new URLSearchParams({ q: `'${id}' in parents and trashed=false`, fields: "nextPageToken,files(id,name,mimeType)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
      if (pageToken) query.set("pageToken", pageToken);
      const data = await json(`https://www.googleapis.com/drive/v3/files?${query}`, { headers });
      files.push(...data.files || []); pageToken = data.nextPageToken || "";
      if (files.length > 8000) throw new Error("Folder Drive quá lớn, hãy chọn nguồn nhỏ hơn.");
    } while (pageToken);
    return files.sort((a,b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  const isFolder = (f) => f.mimeType === "application/vnd.google-apps.folder";
  const link = (id) => `https://drive.google.com/drive/folders/${id}`;
  const tabs = [];
  let readFiles = 0;
  for (const category of (await children(rootId)).filter(isFolder)) {
    onProgress(`Đang quét ${source === "ui" ? "UI" : "Animation"} trên Drive · ${category.name} · ${tabs.length} tab · ${readFiles} file`);
    if (source === "animation" && /_Cocos$/i.test(category.name)) continue;
    const items = [], views = [];
    async function collect(folder, group) {
      onProgress(`Đang đọc folder ${folder.name} · ${tabs.length} tab · ${readFiles} file`);
      const files = await children(folder.id);
      if (source === "animation") {
        const driveImages = files.filter((f) => /\.png$/i.test(f.name)).map((f) => ({ id:f.id, name:f.name }));
        for (const file of files.filter((f) => /\.json$/i.test(f.name))) {
          onProgress(`Đang đọc ${file.name} · ${readFiles} file đã xử lý`);
          const data = await json(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`, { headers });
          if (data.skeleton && data.animations) items.push({ name:file.name.replace(/\.json$/i,""), spineFileName:file.name, kind:"spine", group, driveFolderUrl:link(folder.id), driveFolderName:folder.name, driveImages });
          readFiles += 1;
        }
      } else {
        for (const file of files.filter((f) => f.mimeType.startsWith("image/"))) {
          readFiles += 1;
          const item = { name:file.name, kind:"image", group, driveFolderUrl:link(folder.id), driveFolderName:folder.name, driveImages:[{id:file.id,name:file.name}] };
          const allStatic = category.name.replace(/^\d+_/, "").toLowerCase() === "bigwin-jpwin-totalwin";
          (!allStatic && /(?:^|[_\- ])view(?:[_\- .]|$)/i.test(file.name) ? views : items).push(item);
        }
      }
    }
    const entries = await children(category.id);
    if (source === "ui") await collect(category, "");
    for (const group of entries.filter(isFolder)) await collect(group, group.name);
    tabs.push({ title:category.name.replace(/^\d+_/,""), source, sourceName:category.name, items, views });
  }
  return { tabs, rootName: "Drive" };
}

const catalogOperations = new Map();
function checkCatalogOperation(id) { if (id && catalogOperations.get(id)?.cancelled) throw new Error("Đã huỷ Create / Update Sheet. Dữ liệu đã ghi vẫn được giữ lại."); }
async function cancelCatalogOperation(id) {
  const operation = catalogOperations.get(id);
  if (!operation) return {};
  operation.cancelled = true;
  if (operation.jobId) {
    const token = await accessToken();
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${operation.spreadsheetId}/values`;
    const data = await json(`${base}/${encodeURIComponent(`${quoted(QUEUE_SHEET)}!A:B`)}`, { headers: { Authorization: `Bearer ${token}` } });
    const updates = (data.values || []).flatMap((row,index) => row[0] === operation.jobId && ["queued","processing"].includes(row[1]) ? [{ range:`${quoted(QUEUE_SHEET)}!B${index+1}`, values:[["cancelled"]] }] : []);
    if (updates.length) await json(`${base}:batchUpdate`, { method:"POST", headers:{ Authorization:`Bearer ${token}`, "Content-Type":"application/json" }, body:JSON.stringify({ valueInputOption:"RAW", data:updates }) });
  }
  return {};
}
async function createSourceTab(spreadsheetId, folderUrl, token) {
  const folderId = idFrom(folderUrl, "folder");
  const sourceUrl = folderId ? `https://drive.google.com/drive/folders/${folderId}` : String(folderUrl).trim();
  if (!/^https?:\/\//i.test(sourceUrl)) throw new Error("Link source không hợp lệ.");
  const headers = { Authorization:`Bearer ${token}`, "Content-Type":"application/json" };
  const links = {PSD:[], SPINE:[]};
  const sourceFolders = {};
  async function children(id) {
    const files = []; let pageToken = "";
    do {
      const params = new URLSearchParams({q:`'${id}' in parents and trashed=false`,fields:"nextPageToken,files(id,name,mimeType,webViewLink)",pageSize:"1000",orderBy:"name_natural",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
      if (pageToken) params.set("pageToken",pageToken);
      const page = await json(`https://www.googleapis.com/drive/v3/files?${params}`, {headers});
      files.push(...(page.files || [])); pageToken = page.nextPageToken || "";
      if (files.length > 1000) throw new Error("Folder source quá nhiều file, hãy chọn folder nhỏ hơn.");
    } while (pageToken);
    return files;
  }
  if (folderId) {
    const folder = await json(`https://www.googleapis.com/drive/v3/files/${folderId}?fields=id,name,mimeType&supportsAllDrives=true`, {headers});
    const entries = await children(folderId);
    for (const type of ["PSD","SPINE"]) {
      const match = new RegExp(`(?:^|[-_ ])${type}$`, "i");
      const isFolder = (file) => file.mimeType === "application/vnd.google-apps.folder";
      if (match.test(folder.name)) { sourceFolders[type] = folder; links[type].push(...entries.filter((file) => !isFolder(file))); }
      else {
        for (const child of entries.filter((file) => isFolder(file) && match.test(file.name))) {
          sourceFolders[type] ||= child;
          links[type].push(...(await children(child.id)).filter((file) => !isFolder(file)));
        }
        links[type].push(...entries.filter((file) => !isFolder(file) && new RegExp(`(?:^|[-_ ])${type}(?:\\.[^.]+)?$`, "i").test(file.name)));
      }
      links[type] = [...new Map(links[type].map((file) => [file.id,file])).values()];
    }
  }
  const psdCount = Math.max(7,links.PSD.length), spineCount = Math.max(3,links.SPINE.length);
  const spineHeader = 2 + psdCount, rowCount = spineHeader + 1 + spineCount;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  let metadata = await json(`${base}?fields=sheets.properties`, {headers});
  let sheetId = metadata.sheets?.find((s) => s.properties.title === "SOURCE")?.properties.sheetId;
  if (sheetId == null) {
    const added = await json(`${base}:batchUpdate`, {method:"POST",headers,body:JSON.stringify({requests:[{addSheet:{properties:{title:"SOURCE",index:0}}}]})});
    sheetId = added.replies[0].addSheet.properties.sheetId;
  }
  const grid = {sheetId,startRowIndex:0,endRowIndex:rowCount,startColumnIndex:0,endColumnIndex:4};
  await json(`${base}:batchUpdate`, {method:"POST",headers,body:JSON.stringify({requests:[{unmergeCells:{range:{sheetId,startColumnIndex:0,endColumnIndex:4}}}]})});
  await json(`${base}/values/${encodeURIComponent("'SOURCE'!A:D")}:clear`, {method:"POST",headers,body:"{}"});
  const values = [["No","Description","Status","Note / Link"],["PSD","","",""]];
  for (let i=0;i<psdCount;i++) values.push([i+1,links.PSD[i]?.name || "",links.PSD[i] ? "DONE" : "",i === 0 ? sourceFolders.PSD?.name || "" : ""]);
  values.push(["SPINE","","",""]);
  for (let i=0;i<spineCount;i++) values.push([i+1,links.SPINE[i]?.name || "",links.SPINE[i] ? "DONE" : "",i === 0 ? sourceFolders.SPINE?.name || "" : ""]);
  await json(`${base}/values/${encodeURIComponent("'SOURCE'!A1")}?valueInputOption=RAW`, {method:"PUT",headers,body:JSON.stringify({values})});
  const range = (r1,r2,c1=0,c2=4) => ({sheetId,startRowIndex:r1,endRowIndex:r2,startColumnIndex:c1,endColumnIndex:c2});
  const requests = [
    {updateSheetProperties:{properties:{sheetId,index:0,gridProperties:{frozenRowCount:1}},fields:"index,gridProperties.frozenRowCount"}},
    {repeatCell:{range:grid,cell:{userEnteredFormat:{verticalAlignment:"MIDDLE",wrapStrategy:"WRAP",backgroundColor:{red:1,green:1,blue:1},textFormat:{foregroundColor:{red:0,green:0,blue:0},fontSize:12}}},fields:"userEnteredFormat"}},
    {repeatCell:{range:range(0,1),cell:{userEnteredFormat:{backgroundColor:{red:.07,green:.32,blue:.56},horizontalAlignment:"CENTER",textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:"userEnteredFormat(backgroundColor,horizontalAlignment,textFormat)"}},
    ...[[1,2],[spineHeader,spineHeader+1]].flatMap(([a,b]) => [{mergeCells:{range:range(a,b),mergeType:"MERGE_ALL"}},{repeatCell:{range:range(a,b),cell:{userEnteredFormat:{horizontalAlignment:"CENTER",textFormat:{bold:true,italic:true,fontSize:22}}},fields:"userEnteredFormat(horizontalAlignment,textFormat)"}}]),
    ...[[2,spineHeader,"PSD"],[spineHeader+1,rowCount,"SPINE"]].flatMap(([a,b,type]) => [
      {repeatCell:{range:range(a,b,0,1),cell:{userEnteredFormat:{textFormat:{fontSize:10}}},fields:"userEnteredFormat.textFormat.fontSize"}},
      {repeatCell:{range:range(a,b,2,3),cell:{userEnteredFormat:{textFormat:{fontSize:10}}},fields:"userEnteredFormat.textFormat.fontSize"}},
      {mergeCells:{range:range(a,b,3,4),mergeType:"MERGE_ALL"}},
      ...(sourceFolders[type] ? [{repeatCell:{range:range(a,b,3,4),cell:{userEnteredFormat:{textFormat:{link:{uri:`https://drive.google.com/drive/folders/${sourceFolders[type].id}`},underline:true,foregroundColor:{red:.1,green:.3,blue:.85}}}},fields:"userEnteredFormat.textFormat"}}] : []),
      {repeatCell:{range:range(a,b,2,3),cell:{userEnteredFormat:{backgroundColor:{red:.72,green:.87,blue:.81},horizontalAlignment:"CENTER"},dataValidation:{condition:{type:"ONE_OF_LIST",values:[{userEnteredValue:"DONE"}]},showCustomUi:true,strict:true}},fields:"userEnteredFormat(backgroundColor,horizontalAlignment),dataValidation"}},
      ...links[type].map((file,index) => ({repeatCell:{range:range(a+index,a+index+1,1,2),cell:{userEnteredFormat:{textFormat:{link:{uri:file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`},underline:true,foregroundColor:{red:.1,green:.3,blue:.85}}}},fields:"userEnteredFormat.textFormat"}}))
    ]),
    ...[70,420,130,300].map((pixelSize,index) => ({updateDimensionProperties:{range:{sheetId,dimension:"COLUMNS",startIndex:index,endIndex:index+1},properties:{pixelSize},fields:"pixelSize"}})),
    {updateDimensionProperties:{range:{sheetId,dimension:"ROWS",startIndex:0,endIndex:rowCount},properties:{pixelSize:52},fields:"pixelSize"}},
    {updateBorders:{range:grid,top:{style:"SOLID"},bottom:{style:"SOLID"},left:{style:"SOLID"},right:{style:"SOLID"},innerHorizontal:{style:"SOLID"},innerVertical:{style:"SOLID"}}}
  ];
  await json(`${base}:batchUpdate`, {method:"POST",headers,body:JSON.stringify({requests})});
}

async function createCatalog(sheetUrl, catalog, operationId) {
  if (catalog.uploadMode === "personal" && !SCRIPT_DEPLOYMENT_ID) throw new Error("Sheet riêng chưa được cấu hình Apps Script API. Cần APPS_SCRIPT_DEPLOYMENT_ID trong bản build.");
  if (operationId) catalogOperations.set(operationId, { cancelled:false });
  checkCatalogOperation(operationId);
  const spreadsheetId = idFrom(sheetUrl, "sheet");
  if (!spreadsheetId) throw new Error("Link Google Sheet không hợp lệ.");
  let stage = "Đăng nhập Google";
  try {
  const token = await accessToken();
  if (catalog.uploadMode === "personal") {
    stage = "Kiểm tra quyền chạy Apps Script trên Sheet riêng";
    await processPersonalQueue(spreadsheetId, "preflight");
  }
  stage = "Đọc danh sách tab";
  const metadata = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, { headers: { Authorization: `Bearer ${token}` } });
  const sheets = (metadata.sheets || []).map((sheet) => sheet.properties).sort((a, b) => a.index - b.index);
  const existing = new Set(sheets.map((sheet) => sheet.title));
  const desiredTitles = catalog.tabs.map((tab) => safeSheetTitle(tab.title));
  const requests = [];
  const firstSheet = sheets[0];
  const firstDesired = desiredTitles[0];
  const isDefaultFirstSheet = firstSheet && /^(Sheet\s*1|Trang tính\s*1)$/i.test(firstSheet.title);
  if (firstDesired && isDefaultFirstSheet && !existing.has(firstDesired)) {
    requests.push({ updateSheetProperties: { properties: { sheetId: firstSheet.sheetId, title: firstDesired }, fields: "title" } });
    existing.delete(firstSheet.title);
    existing.add(firstDesired);
  }
  for (const title of desiredTitles) {
    if (!existing.has(title)) {
      requests.push({ addSheet: { properties: { title } } });
      existing.add(title);
    }
  }
  stage = "Tạo tab";
  if (requests.length) await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ requests }) });
  checkCatalogOperation(operationId);
  stage = "Tạo tab SOURCE";
  if (catalog.sourceFolderUrl) await createSourceTab(spreadsheetId, catalog.sourceFolderUrl, token);
  for (const tab of catalog.tabs) {
    checkCatalogOperation(operationId);
    const title = safeSheetTitle(tab.title);
    stage = `Xoá dữ liệu cũ tab ${title}`;
    await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quoted(title)}!A:I`)}:clear`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}" });
    const isUi = tab.source === "ui";
    const columns = ["No", "Type", "Output Images", "Folder", "File Name", ...(isUi ? ["Dimensions"] : []), "Status", "Description/Note", "Demo"];
    const values = [columns, ...tab.items.map((item, index) => {
      let dimensions = "";
      if (isUi && item.localPath) {
        const image = nativeImage.createFromPath(item.localPath);
        if (!image.isEmpty()) { const size = image.getSize(); dimensions = `${size.width} x ${size.height}`; }
      }
      const fileNames = item.fileNames?.join("\n") || item.spineFileName || (!isUi && item.localPath && fs.existsSync(item.localPath)
        ? fs.readdirSync(item.localPath, { withFileTypes: true }).filter((entry) => entry.isFile() && !entry.name.startsWith(".") && !/\.meta$/i.test(entry.name)).map((entry) => entry.name).sort().join("\n") : item.name);
      return [index + 1, isUi ? item.type || "Static" : "Spine", "", item.driveFolderUrl ? item.driveFolderName || item.group || tab.sourceName : "", fileNames, ...(isUi ? [dimensions] : []), "DONE", isUi ? "" : item.description || "", ""];
    })];
    while (isUi && values.length < (tab.views || []).length + 1) values.push(Array(columns.length).fill(""));
    stage = `Ghi dữ liệu tab ${title}`;
    await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quoted(title)}!A1`)}?valueInputOption=RAW`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ values }) });
  }
  stage = "Đọc lại danh sách tab";
  const refreshed = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, { headers: { Authorization: `Bearer ${token}` } });
  const sheetIds = new Map((refreshed.sheets || []).map((sheet) => [sheet.properties.title, sheet.properties.sheetId]));
  for (const tab of catalog.tabs) {
    checkCatalogOperation(operationId);
    const sheetId = sheetIds.get(safeSheetTitle(tab.title));
    if (sheetId == null) continue;
    const dataRowHeight = 220;
    const rowCount = Math.max(2, tab.items.length + 1, (tab.views || []).length + 1);
    const columnCount = tab.source === "ui" ? 9 : 8;
    const statusIndex = tab.source === "ui" ? 6 : 5;
    const widths = tab.source === "ui" ? [40,70,300,220,290,140,80,300,300] : [40,70,300,220,290,80,300,300];
    const layoutRequests = [
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 4, endColumnIndex: 5 }, cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE" } }, fields: "userEnteredFormat(horizontalAlignment,verticalAlignment)" } },
      ...(tab.source === "ui" ? [{ repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 5, endColumnIndex: 6 }, cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE" } }, fields: "userEnteredFormat(horizontalAlignment,verticalAlignment)" } }] : []),
      ...tab.items.map((item, index) => ({ repeatCell: { range: { sheetId, startRowIndex:index + 1, endRowIndex:index + 2, startColumnIndex:3, endColumnIndex:4 }, cell: { userEnteredFormat: { horizontalAlignment:"CENTER", verticalAlignment:"MIDDLE", textFormat: item.driveFolderUrl ? { link:{ uri:item.driveFolderUrl }, underline:true, foregroundColor:{ red:.15, green:.35, blue:.8 } } : { underline:false, foregroundColor:{red:0,green:0,blue:0} } } }, fields:"userEnteredFormat(horizontalAlignment,verticalAlignment,textFormat)" } })),
      ...widths.map((pixelSize, index) => ({ updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: index, endIndex: index + 1 }, properties: { pixelSize }, fields: "pixelSize" } })),
      { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: rowCount, endColumnIndex: columnCount }, cell: { userEnteredFormat: { verticalAlignment: "MIDDLE", wrapStrategy: "WRAP" } }, fields: "userEnteredFormat(verticalAlignment,wrapStrategy)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, endColumnIndex: columnCount }, cell: { userEnteredFormat: { backgroundColor: { red: 1, green: 1, blue: 0 }, textFormat: { bold: true, foregroundColor: { red: 0, green: 0, blue: 0 } }, horizontalAlignment: "CENTER" } }, fields: "userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 1, endColumnIndex: 2 }, cell: { userEnteredFormat: { backgroundColor: { red: .64, green: .76, blue: .89 } } }, fields: "userEnteredFormat.backgroundColor" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: statusIndex, endColumnIndex: statusIndex + 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .74, green: .88, blue: .82 }, horizontalAlignment: "CENTER" } }, fields: "userEnteredFormat(backgroundColor,horizontalAlignment)" } },
      { updateDimensionProperties: { range: { sheetId, dimension: "ROWS", startIndex: 0, endIndex: 1 }, properties: { pixelSize: 38 }, fields: "pixelSize" } },
      { updateDimensionProperties: { range: { sheetId, dimension: "ROWS", startIndex: 1, endIndex: rowCount }, properties: { pixelSize: dataRowHeight }, fields: "pixelSize" } },
      ...tab.items.flatMap((item,index) => item.description ? [{ updateDimensionProperties: { range:{ sheetId,dimension:"ROWS",startIndex:index + 1,endIndex:index + 2 }, properties:{ pixelSize: Math.max(dataRowHeight,Math.min(2000,item.description.split("\n").length * 19 + 24)) },fields:"pixelSize" } }] : []),
      { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 3 }, cell: { userEnteredFormat: { textFormat: { bold: true }, horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", wrapStrategy: "WRAP" } }, fields: "userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE" } }, fields: "userEnteredFormat(horizontalAlignment,verticalAlignment)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 1, endColumnIndex: 2 }, cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE", wrapStrategy: "WRAP" } }, fields: "userEnteredFormat(horizontalAlignment,verticalAlignment,wrapStrategy)" } },
      { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: rowCount, startColumnIndex: 2, endColumnIndex: 3 }, cell: { userEnteredFormat: { horizontalAlignment: "CENTER", verticalAlignment: "MIDDLE" } }, fields: "userEnteredFormat(horizontalAlignment,verticalAlignment)" } },
      { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
    ];
    // Formatting operations are idempotent; keep each batch small and retry transient errors.
    for (let offset = 0; offset < layoutRequests.length; offset += 100) {
      stage = `Định dạng tab ${tab.title} · phần ${Math.floor(offset / 100) + 1}`;
      const body = JSON.stringify({ requests: layoutRequests.slice(offset, offset + 100) });
      for (let attempt = 0; ; attempt++) {
        checkCatalogOperation(operationId);
        try {
          await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body });
          break;
        } catch (error) {
          if (attempt >= 3 || !/^Google API (429|500|502|503|504):/.test(error.message)) throw error;
          await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt + Math.random() * 500));
        }
      }
    }
  }
  checkCatalogOperation(operationId);

  return { spreadsheetId, tabs: catalog.tabs.length, sourceCreated: Boolean(catalog.sourceFolderUrl) };
  } catch (error) { throw new Error(`${stage}: ${error.message || String(error)}`); }
}
async function sheetLastEdit(sheetUrl) {
  const spreadsheetId = idFrom(sheetUrl, 'sheet');
  if (!spreadsheetId) throw new Error('Link Google Sheet không hợp lệ.');
  const token = await accessToken();
  const file = await json(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?supportsAllDrives=true&fields=id,name,modifiedTime,lastModifyingUser(displayName,emailAddress)`, { headers: { Authorization: `Bearer ${token}` } });
  return { name: file.name || '', modifiedTime: file.modifiedTime || '', lastEditor: file.lastModifyingUser || null };
}

async function loadSheet(sheetUrl, tabTitle = "") {
  const spreadsheetId = idFrom(sheetUrl, "sheet");
  if (!spreadsheetId) throw new Error("Link Google Sheet không hợp lệ.");
  const token = await accessToken();
  const metadata = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=properties.title,sheets.properties`, { headers: { Authorization: `Bearer ${token}` } });
  const tabs = (metadata.sheets || []).map((sheet) => sheet.properties.title).filter((title) => title !== QUEUE_SHEET);
  const animationTabs = tabs.filter((title) => /(?:^|_)Spine$|(?:^|_)Symbols?$/i.test(title));
  if (animationTabs.length) tabs.unshift("All animations");
  const selected = tabTitle && tabs.includes(tabTitle) ? tabTitle : tabs[0] || "";
  let rows = [];
  if (selected) {
    const sources = selected === "All animations" ? animationTabs : [selected];
    const groups = await Promise.all(sources.map(async (sheetName) => {
      const data = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quoted(sheetName)}!A:I`)}`, { headers: { Authorization: `Bearer ${token}` } });
      const columns = data.values?.[0] || [];
      const current = columns[4] === "File Name";
      const demoIndex = columns.indexOf("Demo");
      return (data.values || []).slice(1).map((row, index) => ({ sheetName, rowNumber: index + 2, index: row[0] || index + 1, name: current ? row[3] || String(row[4] || "").split("\n")[0].replace(/\.(json|atlas|png)$/i, "") : row[1] || "", preview: row[current ? demoIndex : 2] || "", demoCell: `${current ? String.fromCharCode(65 + demoIndex) : "C"}${index + 2}` })).filter((row) => row.name);
    }));
    rows = groups.flat();
  }
  return { spreadsheetId, title: metadata.properties?.title || "Closure Sheet", tabs, selected, rows };
}

function spinePreviewPayload(item) {
  const hashes = new Set();
  const paths = [...new Set(item.localPaths || [])].filter((filePath) => {
    const hash = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
    if (hashes.has(hash)) return false;
    hashes.add(hash); return true;
  });
  if (!paths.length) throw new Error("Folder Spine không có PNG để tạo preview.");
  const columns = Math.ceil(Math.sqrt(paths.length));
  const rows = Math.ceil(paths.length / columns);
  const width = 276, height = 220;
  const tileWidth = Math.floor(width / columns), tileHeight = Math.floor(height / rows);
  const bitmap = Buffer.alloc(width * height * 4);
  paths.forEach((filePath, index) => {
    const source = nativeImage.createFromPath(filePath);
    if (source.isEmpty()) throw new Error(`Không đọc được PNG: ${path.basename(filePath)}`);
    const size = source.getSize();
    const scale = Math.min(1, Math.max(1, tileWidth - 6) / size.width, Math.max(1, tileHeight - 6) / size.height);
    const w = Math.max(1, Math.round(size.width * scale)), h = Math.max(1, Math.round(size.height * scale));
    const bytes = source.resize({ width: w, height: h, quality: "good" }).toBitmap();
    const x = (index % columns) * tileWidth + Math.floor((tileWidth - w) / 2);
    const y = Math.floor(index / columns) * tileHeight + Math.floor((tileHeight - h) / 2);
    for (let line = 0; line < h; line++) bytes.copy(bitmap, ((y + line) * width + x) * 4, line * w * 4, (line + 1) * w * 4);
  });
  const { localPaths, localPath, ...metadata } = item;
  return { ...metadata, mimeType: "image/png", dataBase64: nativeImage.createFromBitmap(bitmap, { width, height }).toPNG().toString("base64") };
}

function localPreviewPayload(item) {
  if (!item.localPath || !fs.existsSync(item.localPath)) throw new Error(`Không tìm thấy ảnh local: ${item.fileName || "unknown"}`);
  const source = nativeImage.createFromPath(item.localPath);
  if (source.isEmpty()) throw new Error(`Không đọc được ảnh local: ${item.fileName || path.basename(item.localPath)}`);
  const original = source.getSize();
  const scale = Math.min(1, 300 / original.width, 220 / original.height);
  let width = Math.max(1, Math.round(original.width * scale));
  let height = Math.max(1, Math.round(original.height * scale));
  let bytes = source.resize({ width, height, quality: "good" }).toPNG();
  const maxPreviewBytes = 1.5 * 1024 * 1024;
  while (bytes.length > maxPreviewBytes && width > 80 && height > 80) {
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
    bytes = source.resize({ width, height, quality: "good" }).toPNG();
  }
  if (bytes.length > maxPreviewBytes) throw new Error(`Không thể tối ưu ảnh ${item.fileName || "preview"} xuống dưới 2 MB.`);
  const result = { ...item, mimeType: "image/png", dataBase64: bytes.toString("base64") };
  delete result.localPath;
  return result;
}

async function ensureQueueSheet(spreadsheetId, token) {
  const metadata = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, { headers: { Authorization: `Bearer ${token}` } });
  const existing = (metadata.sheets || []).find((sheet) => sheet.properties.title === QUEUE_SHEET);
  if (!existing) {
    await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: QUEUE_SHEET, hidden: true, gridProperties: { rowCount: 2000, columnCount: 40 } } } }] }),
    });
  }
  const headers = [["Job ID", "Status", "Sheet", "Cell", "File name", "MIME type", "Error", "Created at", "Updated at", ...Array.from({ length: 31 }, (_, index) => `Chunk ${index + 1}`)]];
  await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quoted(QUEUE_SHEET)}!A1`)}?valueInputOption=RAW`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ values: headers }),
  });
}

async function queueImages(payload) {
  if (payload.uploadMode === "personal" && !SCRIPT_DEPLOYMENT_ID) throw new Error("Sheet riêng chưa được cấu hình Apps Script API.");
  if (payload.operationId && !catalogOperations.has(payload.operationId)) catalogOperations.set(payload.operationId, {cancelled:false});
  checkCatalogOperation(payload.operationId);
  const spreadsheetId = payload.spreadsheetId || idFrom(CLOSURE_SHEET_URL, "sheet");
  if (payload.uploadMode === "personal") await processPersonalQueue(spreadsheetId, "preflight");
  if (!spreadsheetId) throw new Error("Closure Sheet ID không hợp lệ.");
  const token = await accessToken();
  await ensureQueueSheet(spreadsheetId, token);
  const jobId = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const images = [];
  const cache = new Map();
  const cacheDir = fs.mkdtempSync(path.join(app.getPath("temp"), "xom-thumbnail-"));
  try {
    for (const original of payload.images || []) {
      checkCatalogOperation(payload.operationId);
      let item = original;
      if (item.driveImages?.length) {
        const paths = [];
        for (const file of item.driveImages) {
          if (!cache.has(file.id)) {
            const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`, { headers: { Authorization:`Bearer ${token}` }, signal:AbortSignal.timeout(60000) });
            if (!response.ok) throw new Error(`Không tải được ảnh Drive ${file.name}: ${response.status}`);
            const filePath = path.join(cacheDir, `${cache.size}${path.extname(file.name)}`);
            fs.writeFileSync(filePath, Buffer.from(await response.arrayBuffer())); cache.set(file.id,filePath);
          }
          paths.push(cache.get(file.id));
        }
        item = { ...item, ...(item.kind === "spine" ? { localPaths:paths } : { localPath:paths[0] }) };
      }
      const { driveImages, kind, ...prepared } = item;
      images.push(prepared.localPaths?.length ? spinePreviewPayload(prepared) : prepared.localPath ? localPreviewPayload(prepared) : prepared);
    }
  } finally { fs.rmSync(cacheDir, { recursive:true, force:true }); }
  const rows = images.map((item) => {
    const chunks = String(item.dataBase64 || "").match(new RegExp(`.{1,${QUEUE_CHUNK_SIZE}}`, "g")) || [];
    if (chunks.length > 31) throw new Error(`Ảnh ${item.fileName || "preview"} vẫn quá lớn cho upload queue.`);
    return [jobId, "queued", item.sheetName, item.cell, item.fileName, item.mimeType || "image/png", "", createdAt, createdAt, ...chunks];
  });
  checkCatalogOperation(payload.operationId);
  if (!rows.length) return { jobId, total: 0 };
  // Register before writing so Cancel can mark batches already accepted by Google.
  if (payload.operationId) Object.assign(catalogOperations.get(payload.operationId), {jobId, spreadsheetId});
  const batches = [];
  let batch = [], bytes = 0;
  for (const row of rows) {
    const rowBytes = Buffer.byteLength(JSON.stringify(row), 'utf8') + 1;
    if (batch.length && (bytes + rowBytes > 1_500_000 || batch.length >= 10)) {
      batches.push(batch); batch = []; bytes = 0;
    }
    batch.push(row); bytes += rowBytes;
  }
  if (batch.length) batches.push(batch);
  for (let index = 0; index < batches.length; index++) {
    checkCatalogOperation(payload.operationId);
    try {
      // Do not retry append blindly: a failed response may still have inserted rows.
      await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(`${quoted(QUEUE_SHEET)}!A:AN`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ values: batches[index] }),
      });
    } catch (error) {
      if (payload.operationId) await cancelCatalogOperation(payload.operationId).catch(() => {});
      throw new Error(`Ghi queue ảnh · gói ${index + 1}/${batches.length}: ${error.message}`);
    }
    if (payload.operationId && catalogOperations.get(payload.operationId).cancelled) await cancelCatalogOperation(payload.operationId);
    checkCatalogOperation(payload.operationId);
  }
  return { jobId, total: rows.length };
}

async function processPersonalQueue(spreadsheetId, jobId) {
  if (!SCRIPT_DEPLOYMENT_ID) throw new Error('Sheet riêng chưa được cấu hình Apps Script API.');
  if (!/^[\w-]+$/.test(spreadsheetId) || !/^[\w-]+$/.test(jobId)) throw new Error('Sheet/job ID không hợp lệ.');
  const token = await accessToken();
  const response = await json(`https://script.googleapis.com/v1/scripts/${encodeURIComponent(SCRIPT_DEPLOYMENT_ID)}:run`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ function: 'processPersonalClosureQueue', parameters: [spreadsheetId, jobId] }),
  });
  if (response.error) {
    const detail = response.error.details?.find(item => item.errorMessage)?.errorMessage;
    throw new Error(`Apps Script API: ${detail || response.error.message || 'Không thực thi được script.'}`);
  }
  if (!response.done) throw new Error('Apps Script API chưa trả kết quả hoàn tất.');
  return response.response?.result || {};
}
async function createPersonalSheet() {
  if (!SCRIPT_DEPLOYMENT_ID) throw new Error('Sheet riêng chưa được cấu hình Apps Script API.');
  const token = await accessToken();
  const sheet = await json('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { title: 'Closure Sheet' } }),
  });
  return { sheetUrl: sheet.spreadsheetUrl, spreadsheetId: sheet.spreadsheetId };
}

async function queueStatus(jobId, spreadsheetId = "") {
  const targetId = spreadsheetId || idFrom(CLOSURE_SHEET_URL, "sheet");
  if (!targetId || !jobId) throw new Error("Upload queue không hợp lệ.");
  const token = await accessToken();
  const data = await json(`https://sheets.googleapis.com/v4/spreadsheets/${targetId}/values/${encodeURIComponent(`${quoted(QUEUE_SHEET)}!A:G`)}`, { headers: { Authorization: `Bearer ${token}` } });
  const rows = (data.values || []).slice(1).filter((row) => row[0] === jobId);
  const counts = { queued: 0, processing: 0, done: 0, error: 0 };
  rows.forEach((row) => { const status = row[1] || "queued"; counts[status] = (counts[status] || 0) + 1; });
  const errors = rows.filter((row) => row[1] === "error").map((row) => `${row[4] || "Image"}: ${row[6] || "Upload failed"}`);
  return { total: rows.length, ...counts, errors };
}

async function clearCatalog(sheetUrl = CLOSURE_SHEET_URL) {
  const spreadsheetId = idFrom(sheetUrl, "sheet");
  if (!spreadsheetId) throw new Error("CLOSURE_SHEET_URL không hợp lệ.");
  const token = await accessToken();
  const metadata = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const sheets = (metadata.sheets || []).map((sheet) => sheet.properties);
  const usedIds = new Set(sheets.map((sheet) => sheet.sheetId));
  let temporarySheetId = 900000000 + Math.floor(Math.random() * 90000000);
  while (usedIds.has(temporarySheetId)) temporarySheetId += 1;
  const temporaryTitle = `__closure_reset_${Date.now()}__`;
  const requests = [
    { addSheet: { properties: { sheetId: temporarySheetId, title: temporaryTitle } } },
    ...sheets.map((sheet) => ({ deleteSheet: { sheetId: sheet.sheetId } })),
    { updateSheetProperties: { properties: { sheetId: temporarySheetId, title: "Sheet1", index: 0 }, fields: "title,index" } },
  ];
  await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  return { cleared: true };
}

const ownerTransfers = new Map();
async function browseDriveFolders({ folderId = "shared", pageToken = "", search = "" } = {}) {
  if (!["root", "shared"].includes(folderId) && !/^[\w-]+$/.test(folderId)) throw new Error("Folder ID không hợp lệ.");
  const token = await accessToken();
  const searchName = String(search).trim().slice(0,200).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const params = new URLSearchParams({ q:`trashed=false and mimeType='application/vnd.google-apps.folder' and ${folderId === "shared" ? "sharedWithMe=true" : `'${folderId}' in parents`}${searchName ? ` and name contains '${searchName}'` : ""}`, fields:"nextPageToken,files(id,name)", orderBy:"name_natural", pageSize:"100", supportsAllDrives:"true", includeItemsFromAllDrives:"true" });
  if (pageToken) params.set("pageToken", pageToken);
  return json(`https://www.googleapis.com/drive/v3/files?${params}`, { headers:{ Authorization:`Bearer ${token}` } });
}

async function moveSheetToFolder(payload) {
  const sheetId = idFrom(payload.sheetUrl, "sheet");
  const folderId = idFrom(payload.folderUrl, "folder");
  if (!sheetId || !folderId) throw new Error("Nhập link Sheet và folder Drive hợp lệ.");
  const token = await accessToken();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const base = "https://www.googleapis.com/drive/v3/files";
  const folder = await json(`${base}/${folderId}?fields=id,name,mimeType&supportsAllDrives=true`, { headers });
  if (folder.mimeType !== "application/vnd.google-apps.folder") throw new Error("Link đích phải là folder Drive.");
  const sheet = await json(`${base}/${sheetId}?fields=id,name,mimeType,parents&supportsAllDrives=true`, { headers });
  if (sheet.mimeType !== "application/vnd.google-apps.spreadsheet") throw new Error("Link nguồn phải là Google Sheet.");
  if (!sheet.parents?.includes(folderId)) {
    const params = new URLSearchParams({ addParents:folderId, supportsAllDrives:"true", fields:"id,name,parents" });
    if (sheet.parents?.length) params.set("removeParents", sheet.parents.join(","));
    await json(`${base}/${sheetId}?${params}`, { method:"PATCH", headers, body:"{}" });
  }
  return { name:sheet.name, folderName:folder.name };
}

async function transferOwnership(payload, control) {
  const sheetId = idFrom(payload.sheetUrl, "sheet");
  const folderId = idFrom(payload.driveUrl, "folder");
  const email = String(payload.email || "").trim().toLowerCase();
  const kind = payload.kind;
  if (!["sheet", "folder"].includes(kind) || (kind === "sheet" ? !sheetId : !folderId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Nhập đúng đường dẫn và email nhận cho phần cần chuyển.");
  const token = await accessToken();
  const user = await userInfo(token);
  if (email === user.email?.toLowerCase()) throw new Error("Email nhận đang là tài khoản đăng nhập.");
  if (!ownershipDomainsAllowed(user.email, email)) throw new Error("Chỉ chuyển owner trong công ty (enotion.io / tekgon.com) hoặc cùng domain đăng nhập.");
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const base = "https://www.googleapis.com/drive/v3/files";
  const resource = await json(`${base}/${kind === "sheet" ? sheetId : folderId}?fields=id,name,mimeType,driveId,ownedByMe&supportsAllDrives=true`, { headers });
  if (kind === "folder" && resource.mimeType !== "application/vnd.google-apps.folder") throw new Error("Drive path phải là folder.");
  if (kind === "sheet" && resource.mimeType !== "application/vnd.google-apps.spreadsheet") throw new Error("Link phải trỏ đến Google Sheet.");
  if (resource.driveId) throw new Error("Shared Drive thuộc tổ chức, không thể chuyển owner cá nhân.");
  if (kind === "sheet" && !resource.ownedByMe) throw new Error("Bạn không sở hữu Sheet này nên không thể chuyển owner.");
  const targets = new Map();
  const visited = new Set();
  let folders = 0, files = 0, processed = 0, transferredFolders = 0, transferredFiles = 0;
  const report = (phase, current = '') => control.onProgress?.({ phase, current, folders, files, processed, total: targets.size, transferredFolders, transferredFiles });
  report('scanning');
  async function visit(item) {
    if (control.cancelled) return;
    if (visited.has(item.id)) return;
    visited.add(item.id); targets.set(item.id, item);
    if (item.mimeType === "application/vnd.google-apps.folder") folders++; else files++;
    report('scanning', item.displayPath || item.name);
    if (item.mimeType !== "application/vnd.google-apps.folder") return;
    let pageToken = "";
    do {
      if (control.cancelled) break;
      const params = new URLSearchParams({ q: `'${item.id}' in parents and trashed=false`, fields: "nextPageToken,files(id,name,mimeType,ownedByMe)", pageSize: "1000" });
      if (pageToken) params.set("pageToken", pageToken);
      let page;
      try { page = await json(`${base}?${params}`, { headers }); }
      catch (error) { if (/permission|forbidden|not found|access denied|insufficient/i.test(error.message)) return; throw error; }
      for (const child of page.files || []) { child.displayPath = `${item.displayPath || item.name}/${child.name}`; await visit(child); }
      pageToken = page.nextPageToken || "";
    } while (pageToken);
  }
  await visit(resource);
  const results = [];
  // Transfer children before parents; do not follow Drive shortcuts.
  for (const item of Array.from(targets.values()).reverse()) {
    if (control.cancelled) break;
    report('transferring', item.displayPath || item.name);
    if (control.cancelled) break;
    if (item.ownedByMe === false) { processed++; report('transferring', item.displayPath || item.name); continue; }
    try {
      const permissions = await json(`${base}/${item.id}/permissions?fields=permissions(id,emailAddress,role)`, { headers });
      const existing = permissions.permissions?.find((p) => p.emailAddress?.toLowerCase() === email);
      if (control.cancelled) break;
      if (existing?.role !== "owner") {
        await json(`${base}/${item.id}/permissions${existing ? `/${existing.id}` : ""}?transferOwnership=true&sendNotificationEmail=true`, {
          method: existing ? "PATCH" : "POST", headers,
          body: JSON.stringify(existing ? { role: "owner" } : { type: "user", role: "owner", emailAddress: email }),
        });
      }
      results.push({ name: item.name, displayPath: item.displayPath || item.name, id: item.id, isFolder: item.mimeType === "application/vnd.google-apps.folder", ok: true });
      if (item.mimeType === "application/vnd.google-apps.folder") transferredFolders++; else transferredFiles++;
    } catch (error) { results.push({ name: item.name, ok: false, error: error.message }); }
    processed++;
    report('transferring', item.displayPath || item.name);
  }
  report(control.cancelled ? 'cancelled' : 'completed');
  return { results, cancelled: control.cancelled, total: results.length, done: results.filter((item) => item.ok).length };
}

async function animationNotes(action, payload, onProgress = () => {}) {
  const token = await accessToken();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const spreadsheetId = idFrom(NOTES_SHEET_URL, "sheet");
  if (!spreadsheetId) throw new Error("Chưa cấu hình ANIMATION_NOTES_SHEET_URL trong env.");
  if (action === "games") {
    const database = await json(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties`, { headers });
    return { games: (database.sheets || []).map((s) => s.properties.title).filter((title) => /^\d+$/.test(title)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
  }
  const gameId = String(payload.gameId || "").trim();
  if (!/^\d+$/.test(gameId)) throw new Error("Game ID chỉ gồm chữ số.");
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  const range = encodeURIComponent(`${quoted(gameId)}!A:H`);
  const metadata = await json(`${base}?fields=sheets.properties`, { headers });
  const tab = metadata.sheets?.find((s) => s.properties.title === gameId);
  let stored = [];
  if (tab) {
    const data = await json(`${base}/values/${range}`, { headers });
    stored = (data.values || []).slice(1).filter((r) => r[0]).map((r) => ({ fileId: r[0], name: r[1] || "", animation: r[2] || "", note: r[3] || "", general: r[4] || "", status: r[5] || "active", folder: r[6] || "" }));
  }
  if (action === "load") return { rows: stored };
  let rows;
  if (action === "scan") {
    const folderId = idFrom(payload.driveUrl, "folder");
    if (!folderId) throw new Error("Nhập link hoặc ID folder Drive hợp lệ.");
    const fresh = []; const visited = new Set();
    let filesRead = 0;
    async function visit(id, folder) {
      if (visited.has(id)) return; visited.add(id);
      onProgress(`Đang quét ${folder || "folder gốc"} · ${visited.size} folder · ${filesRead} file Spine · ${fresh.length} anim`);
      let pageToken = "";
      do {
        const params = new URLSearchParams({ q: `'${id}' in parents and trashed=false`, fields: "nextPageToken,files(id,name,mimeType)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
        if (pageToken) params.set("pageToken", pageToken);
        const page = await json(`https://www.googleapis.com/drive/v3/files?${params}`, { headers });
        for (const file of page.files || []) {
          if (file.mimeType === "application/vnd.google-apps.folder") await visit(file.id, `${folder}/${file.name}`);
          else if (/\.json$/i.test(file.name) && !/\.meta$/i.test(file.name)) {
            onProgress(`Đang đọc ${file.name} · ${visited.size} folder · ${filesRead} file Spine · ${fresh.length} anim`);
            const data = await json(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`, { headers, signal: AbortSignal.timeout(60000) });
            if (!data.skeleton || !data.animations) continue;
            filesRead += 1;
            for (const animation of Object.keys(data.animations)) fresh.push({ fileId: file.id, name: file.name.replace(/\.json$/i, ""), animation, folder, status: "active" });
          }
        }
        pageToken = page.nextPageToken || "";
      } while (pageToken);
    }
    await visit(folderId, "");
    const key = (r) => `${r.fileId}\n${r.animation}`;
    const old = new Map(stored.map((r) => [key(r), r]));
    const seen = new Set(fresh.map(key));
    rows = fresh.map((r) => ({ ...old.get(key(r)), ...r, note: old.get(key(r))?.note || "", general: old.get(key(r))?.general || "" }));
    rows.push(...stored.filter((r) => !seen.has(key(r))).map((r) => ({ ...r, status: "missing" })));
    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.animation.localeCompare(b.animation));
    return animationNotes("save", { gameId, rows });
  }
  if (action === "save-spine") {
    const edits = new Map((payload.rows || []).filter((row) => row.fileId === payload.fileId).map((row) => [row.animation, row]));
    if (!stored.some((row) => row.fileId === payload.fileId)) throw new Error("Không tìm thấy Spine trên database. Load hoặc Scan lại.");
    const rows = stored.map((row) => {
      const edit = row.fileId === payload.fileId ? edits.get(row.animation) : null;
      return edit ? { ...row, note: String(edit.note || ""), general: String(edit.general || "") } : row;
    });
    return animationNotes("save", { gameId, rows });
  }
  if (action === "save-note") {
    let changed = false;
    const updated = stored.map((row) => {
      if (row.fileId !== payload.fileId || (!payload.general && row.animation !== payload.animation)) return row;
      changed = true;
      return { ...row, [payload.general ? "general" : "note"]: String(payload.text || "") };
    });
    if (!changed) throw new Error("Không tìm thấy animation trên database. Scan hoặc Load lại game.");
    return animationNotes("save", { gameId, rows: updated });
  }
  if (action !== "save") throw new Error("Notes action không hợp lệ.");
  const edits = new Map((payload.rows || []).map((r) => [`${r.fileId}\n${r.animation}`, r]));
  rows = stored.map((r) => edits.get(`${r.fileId}\n${r.animation}`) || r);
  const keys = new Set(rows.map((r) => `${r.fileId}\n${r.animation}`));
  rows.push(...Array.from(edits.values()).filter((r) => !keys.has(`${r.fileId}\n${r.animation}`)));
  if (!tab) await json(`${base}:batchUpdate`, { method: "POST", headers, body: JSON.stringify({ requests: [{ addSheet: { properties: { title: gameId, gridProperties: { frozenRowCount: 1 } } } }] }) });
  const values = [["Drive file ID", "Spine", "Animation", "Hướng dẫn gọi", "Ghi chú Spine", "Status", "Folder", "Updated at"], ...rows.map((r) => [r.fileId, r.name, r.animation, r.note || "", r.general || "", r.status || "active", r.folder || "", new Date().toISOString()])];
  await json(`${base}/values/${encodeURIComponent(`${quoted(gameId)}!A1`)}?valueInputOption=RAW`, { method: "PUT", headers, body: JSON.stringify({ values }) });
  return { rows };
}

export function registerGoogleWorkspaceHandlers(ipcMain) {
  ipcMain.handle("animation-notes", async (event, action, payload) => { try { return { ok: true, ...await animationNotes(action, payload, (message) => { if (!event.sender.isDestroyed()) event.sender.send("animation-notes-progress", message); }) }; } catch (error) { return { ok: false, error: error.message }; } });
  ipcMain.handle("workspace-transfer-owner", wrapTransfer);
  ipcMain.handle("workspace-cancel-transfer-owner", (event) => {
    const control = ownerTransfers.get(event.sender.id);
    if (control) control.cancelled = true;
    return { ok: true };
  });
  async function wrapTransfer(event, payload) {
    const id = event.sender.id;
    if (ownerTransfers.has(id)) return { ok:false, error:"Đang có một lượt chuyển owner chạy." };
    let lastSentAt = 0, lastPhase = '';
    const control = { cancelled:false, onProgress(progress) {
      const now = Date.now();
      if (progress.phase === lastPhase && now - lastSentAt < 150 && progress.processed !== progress.total) return;
      lastSentAt = now; lastPhase = progress.phase;
      if (!event.sender.isDestroyed()) event.sender.send('ownership-transfer-progress', progress);
    } }; ownerTransfers.set(id, control);
    try { return { ok: true, ...await transferOwnership(payload, control) }; }
    catch (error) { return { ok: false, error: error.message }; }
    finally { ownerTransfers.delete(id); }
  }
  const wrap = (handler) => async (_event, ...args) => { try { return { ok: true, ...(await handler(...args)) }; } catch (error) { return { ok: false, error: error.message || String(error) }; } };
  ipcMain.handle("workspace-google-status", wrap(status));
  ipcMain.handle("workspace-google-sign-in", wrap(signIn));
  ipcMain.handle("workspace-google-sign-out", async () => { const store = readStore(); delete store.tokens; delete store.user; writeStore(store); return { ok: true }; });
  ipcMain.handle("workspace-browse-folders", wrap(browseDriveFolders));
  ipcMain.handle("workspace-move-sheet", wrap(moveSheetToFolder));
  ipcMain.handle("workspace-create-catalog", wrap(createCatalog));
  ipcMain.handle("workspace-cancel-catalog", wrap(cancelCatalogOperation));
  ipcMain.handle("workspace-finish-catalog", (_event,id) => { catalogOperations.delete(id); return {ok:true}; });
  ipcMain.handle("workspace-sheet-last-edit", wrap(sheetLastEdit));
  ipcMain.handle("workspace-load-sheet", wrap(loadSheet));
  ipcMain.handle("workspace-process-personal-queue", wrap(processPersonalQueue));
  ipcMain.handle("workspace-create-personal-sheet", wrap(createPersonalSheet));
  ipcMain.handle("workspace-clear-catalog", wrap(clearCatalog));
  ipcMain.handle("workspace-queue-images", wrap(queueImages));
  ipcMain.handle("workspace-queue-status", wrap(queueStatus));
}
