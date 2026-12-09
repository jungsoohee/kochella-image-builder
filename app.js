"use strict";

const $ = id => document.getElementById(id);
const colors = ["#FFFDF7","#F6F0E7","#F7F4F0","#FAF4E4","#EFE4CE","#FBFAF8","#EEEAE3"];
const lightNames = ["왼쪽 앞","오른쪽 옆","왼쪽 위 대각선","오른쪽 뒤"];
const fabricNames = ["아이보리 골지","베이지 캐시미어","크림 니트","부드러운 아이보리 니트","베이지 굵은 니트"];
const defaults = {format:null,space:null,hand:null,camera:null,light:null,filter:null,filterStrength:60,fabric:null,color:colors[0],refs:{}};
const productRule = "Use the attached Kochella fabric shaver photos as the reference for the exact product. Preserve the white housing, open-loop handle, circular perforated metal shaving foil, dark translucent removable lint bin, gold-toned control buttons and rear trim, and the placement of the side logo. Keep the shaving foil and rear panel on their correct opposite ends.";
const textureRule = "PRODUCT MATERIAL FIDELITY: Match each visible surface to the product reference photos. Reference materials take priority over styling, color grading, and grain instructions. Keep the white molded plastic smooth with its original fine microtexture and soft satin finish. Preserve the circular foil as reflective perforated metal, with crisp real openings and natural highlights. Keep the removable lint bin smoky and translucent, with its original tint and opacity. Match the gold-tone trim and buttons to the reference in color, texture, and gloss. Apply the chosen lighting and color grade through physically plausible highlights and shadows while preserving the product’s material colors and finish. Keep any 35 mm grain subtle and photographic. Avoid invented speckling, roughened plastic, waxy smoothing, wet gloss, and painted-over details.";
let state = structuredClone(defaults);
try { Object.assign(state, JSON.parse(localStorage.getItem("kochella-settings-v1") || "{}")); } catch {}
const extraPromptKey = "kochella-extra-prompt";
let extraPrompt = {korean:"",english:""};
try { extraPrompt = JSON.parse(localStorage.getItem(extraPromptKey)) || extraPrompt; } catch {}
let refTab = "product";
let draft = null;
let previousAuto = "";
let currentRevision;
let comparedVersionId = null;
let results = [];
let toastTimer;

function notify(message) {
  $("toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").textContent = "", 3400);
}
function element(tag, cls, content) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (content) node.textContent = content;
  return node;
}
function button(label, cls, action) {
  const node = element("button", cls, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
function saveState() {
  try { localStorage.setItem("kochella-settings-v1", JSON.stringify(state)); } catch {}
}
function activeTab() {
  return ["camera","filter"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "builder";
}
function change(key, value, focus) {
  state[key] = state[key] === value && key !== "color" ? null : value;
  if (key === "space") refTab = state.space === null ? "product" : copy.spaces[state.space][2];
  if (key === "fabric" && state.fabric !== null) refTab = "fabric";
  if (key === "format" && state.format === 0 && refTab !== "fabric") refTab = "product";
  saveState();
  render();
  document.querySelector('[data-control="' + focus + '"]')?.focus({preventScroll:true});
}
function group(label, options, key) {
  const section = element("section","group");
  section.append(element("h3","",label));
  const choices = element("div","choices");
  options.forEach((label,i) => {
    const id = key + "-" + i;
    const choice = button(label,"chip", () => change(key,i,id));
    choice.dataset.control = id;
    choice.setAttribute("aria-pressed", state[key] === i);
    choices.append(choice);
  });
  section.append(choices);
  return section;
}
function renderSettings() {
  const tab = activeTab();
  document.querySelectorAll("[data-tab]").forEach(link => {
    if (link.dataset.tab === tab) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  const root = $("settings");
  root.replaceChildren();
  $("settings-heading").textContent = {builder:"빌더 설정",camera:"카메라 설정",filter:"필터 설정"}[tab];
  if (tab === "builder") {
    root.append(group("이미지",copy.formats.map(x=>x[0]),"format"));
    if (state.format === 0) {
      const section = element("section","group");
      section.append(element("h3","","썸네일 배경 색상"));
      const box = element("div","swatches");
      colors.forEach((color,i) => {
        const id = "color-" + i;
        const swatch = button("","swatch",() => change("color",color,id));
        swatch.dataset.control = id;
        swatch.style.backgroundColor = color;
        swatch.title = color;
        swatch.setAttribute("aria-label",color);
        swatch.setAttribute("aria-pressed",state.color === color);
        box.append(swatch);
      });
      section.append(box,element("p","small-note",state.color));
      root.append(section);
    } else {
      root.append(group("공간",copy.spaces.map(x=>x[0]),"space"));
    }
    root.append(group("손 포즈",copy.hands.map(x=>x[0]),"hand"),group("패브릭",fabricNames,"fabric"));
  }
  if (tab === "camera") {
    root.append(group("카메라",copy.cameras.map(x=>x[0]),"camera"));
    root.append(group("빛 방향",copy.lights.map((_,i) => lightNames[i%4] + (i<4 ? " 30°" : " 45°")),"light"));
  }
  if (tab === "filter") root.append(filterStrengthControl(),filterCards());
}
function filterStrengthControl() {
  const section = element("section","group filter-strength");
  const label = element("label","","필터 강도");
  label.htmlFor = "filter-strength";
  const slider = element("input");
  Object.assign(slider,{id:"filter-strength",type:"range",min:0,max:100,step:1,value:state.filterStrength});
  slider.disabled = state.filter === null;
  const value = element("output","","" + slider.value + "%");
  value.htmlFor = slider.id;
  slider.setAttribute("aria-valuetext",value.value);
  slider.addEventListener("input", () => {
    state.filterStrength = slider.valueAsNumber;
    value.value = slider.value + "%";
    slider.setAttribute("aria-valuetext",value.value);
    saveState();
    updatePrompt();
  });
  section.append(label,value,slider);
  if (slider.disabled) section.append(element("p","small-note","아래에서 필터를 먼저 선택하세요."));
  return section;
}
function filterCards() {
  const section = element("section","group filter-grid");
  section.setAttribute("aria-label","필터 미리보기");
  const descriptions = [
    "은은한 꿀빛", "밝고 살짝 서늘하게", "차분한 저채도", "깊은 그림자와 온기",
    "자연스러운 주광", "부드러운 필름 톤", "밝고 옅은 그림자", "따뜻한 오후의 빛"
  ];
  copy.filters.forEach(([label], i) => {
    const id = "filter-" + i;
    const card = button("", "filter-card", () => change("filter", i, id));
    card.dataset.control = id;
    card.setAttribute("aria-pressed", state.filter === i);
    const preview = element("span","filter-preview");
    const photo = element("img");
    Object.assign(photo,{src:"assets/filter-look-" + i + ".jpg", alt:"", width:240, height:155});
    preview.append(photo);
    card.append(preview, element("span","filter-name",label), element("small","filter-description",descriptions[i]));
    section.append(card);
  });
  return section;
}

function assemble() {
  const sections = [state.format === null ? "" : copy.formats[state.format][1], productRule,copy.base,textureRule];
  sections.push("REAL-WORLD PRODUCT SCALE: Render the fabric shaver at its actual size of 164 × 108 × 64 mm. Its longest dimension is about the length of one adult woman’s hand, measured from wrist crease to fingertips. Keep its apparent size consistent with nearby hands, mugs, books, and furniture at the same depth. Use natural perspective and avoid forced perspective or any enlargement that makes the product look oversized relative to its surroundings.");
  if (state.format === 0) sections.push("THUMBNAIL BACKGROUND COLOR: " + state.color + ".",copy.thumbnail);
  else if (state.space !== null) sections.push(copy.spaces[state.space][1]);
  if (state.hand !== null) sections.push(copy.hands[state.hand][1]);
  if (state.fabric !== null) {
    const fabrics = ["ivory rib-knit fabric","soft beige cashmere-knit fabric","cream knit with visible stitches","soft ivory knit with natural folds","chunky beige sweater knit"];
    sections.push("FABRIC: " + fabrics[state.fabric] + ". Follow the selected fabric reference for weave, color, and drape.");
  }
  if (state.camera !== null) sections.push(copy.cameras[state.camera][1] + " Use this explicit camera choice for framing.");
  if (state.light !== null) sections.push("LIGHT DIRECTION: " + copy.lights[state.light]);
  if (state.filter !== null) {
    const strength = state.filterStrength;
    if (strength === 0) {
      sections.push("FILTER STRENGTH: 0%. Use the scene's natural lighting and color without the selected filter's look.");
    } else {
      sections.push(copy.filters[state.filter][1] + "\nFILTER STRENGTH: " + strength +
        "%. Blend this look with the scene's natural lighting and color at the stated intensity. Preserve the product's reference colors and material finish.");
    }
  }
  const refs = selectedRefs();
  if (refs.length) {
    const notes = refs.map(({src,name,role:customRole}, index) => {
      const type = src.split("/").at(-1).split("-")[0];
      const role = {product:"exact product shape, materials, and visible details", living:"living room layout, lighting, and materials", tv:"TV console placement and materials", hall:"hallway sideboard and styling", built:"built-in shelving and finishes", laundry:"laundry room layout and materials", fabric:"fabric weave, color, and folds"}[type];
      return (index + 1) + ". " + name + " — " + (customRole || role) + ".";
    });
    sections.push("SELECTED IMAGE REFERENCES (numbered in this order when pasted as a reference sheet):\n" + notes.join("\n"));
  }
  if (extraPrompt.english) sections.push("ADDITIONAL INSTRUCTIONS:\n" + extraPrompt.english);
  return sections.filter(Boolean).join("\n\n");
}
function updatePrompt() {
  const generated = assemble();
  if (previousAuto && previousAuto !== generated && draft !== null) {
    if (draft.includes(previousAuto)) draft = draft.replace(previousAuto,generated);
    else {
      const before = previousAuto.split("\n\n");
      const after = generated.split("\n\n");
      const edited = draft.split("\n\n");
      for (const removed of before.filter(part => !after.includes(part))) {
        const index = edited.indexOf(removed);
        if (index >= 0) edited.splice(index,1);
      }
      for (const added of after.filter(part => !before.includes(part))) {
        const anchor = after.slice(0,after.indexOf(added)).reverse().find(part => edited.includes(part));
        edited.splice(anchor ? edited.indexOf(anchor)+1 : 0,0,added);
      }
      draft = edited.join("\n\n");
    }
  }
  previousAuto = generated;
  $("prompt").value = draft ?? generated;
  $("restore").hidden = draft === null;
}
$("prompt").addEventListener("input", () => {
  draft = $("prompt").value;
  $("restore").hidden = false;
});
$("restore").addEventListener("click", () => { draft=null; updatePrompt(); });
const koreanField = $("extra-korean");
const englishField = $("extra-english");
const extraStatus = $("extra-status");
function showEnglishField(show) {
  for (const id of ["extra-english-label","extra-english","extra-save-english"]) $(id).hidden = !show;
}
function saveExtraPrompt(korean, english) {
  extraPrompt = {korean,english};
  let saved = true;
  try { localStorage.setItem(extraPromptKey, JSON.stringify(extraPrompt)); } catch { saved = false; }
  koreanField.value = korean;
  englishField.value = english;
  showEnglishField(Boolean(english));
  $("extra-remove").hidden = !english;
  updatePrompt();
  extraStatus.textContent = saved
    ? (english ? "영문 프롬프트에 반영했어요." : "추가 문구를 삭제했어요.")
    : "현재 화면에 반영했어요. 새로고침 후에는 이전 저장 내용이 표시될 수 있어요.";
}
koreanField.value = extraPrompt.korean;
englishField.value = extraPrompt.english;
showEnglishField(Boolean(extraPrompt.english));
$("extra-remove").hidden = !extraPrompt.english;
$("extra-remove").addEventListener("click", () => saveExtraPrompt("", ""));
$("extra-save-english").addEventListener("click", () => {
  const english = englishField.value.trim();
  if (english) saveExtraPrompt(koreanField.value.trim(), english);
  else extraStatus.textContent = "영문 문구를 입력하세요.";
});
$("extra-prompt-form").addEventListener("submit", async event => {
  event.preventDefault();
  const korean = koreanField.value.trim();
  if (!korean) {
    extraStatus.textContent = "추가할 한글 문구를 입력하세요.";
    koreanField.focus();
    return;
  }
  const save = $("extra-save");
  const busyFields = [save, koreanField, englishField, $("extra-remove"), $("extra-save-english")];
  busyFields.forEach(field => field.disabled = true);
  let translator;
  try {
    extraStatus.textContent = "영어로 번역하고 있어요.";
    const options = {sourceLanguage:"ko",targetLanguage:"en"};
    if (!window.Translator || await Translator.availability(options) === "unavailable") {
      showEnglishField(true);
      extraStatus.textContent = "이 브라우저에서는 자동 번역을 지원하지 않아요. 데스크톱 Chrome에서 열거나 영문을 직접 입력해 저장할 수 있어요.";
      return;
    }
    translator = await Translator.create({...options, monitor(monitor) {
      monitor.addEventListener("downloadprogress", event => {
        extraStatus.textContent = "번역 언어팩 준비 중 · " + Math.round(event.loaded * 100) + "%";
      });
    }});
    const english = (await translator.translate(korean)).trim();
    if (!english) throw new Error("Empty translation");
    saveExtraPrompt(korean, english);
  } catch {
    showEnglishField(true);
    extraStatus.textContent = "자동 번역을 완료하지 못했어요. 다시 시도하거나 영문을 직접 입력해 저장할 수 있어요.";
  } finally {
    translator?.destroy();
    busyFields.forEach(field => field.disabled = false);
  }
});

const customReferenceUrls = new Map();
assets.custom = [];
const referenceLabels = {custom:"추가 공간",product:"제품",living:"거실",tv:"TV 앞 서랍장",hall:"복도 수납장",built:"붙박이장",laundry:"세탁실",fabric:"패브릭"};
function refSelection(groupKey) {
  if (state.refs[groupKey]) return state.refs[groupKey];
  if (groupKey === "product") return [assets.product[0].src,assets.product[14].src,assets.product[15].src];
  if (groupKey === "fabric" && state.fabric !== null) return [assets.fabric[state.fabric].src];
  if (state.space !== null && copy.spaces[state.space][2] === groupKey) return [assets[groupKey][0].src];
  return [];
}
function selectedRefs() {
  const groups = ["product"];
  if (state.format !== 0 && state.space !== null) groups.push(copy.spaces[state.space][2]);
  if (state.fabric !== null) groups.push("fabric");
  for (const key of Object.keys(state.refs)) {
    if (state.format !== 0 || key === "product" || key === "fabric" || key === "custom") {
      if (!groups.includes(key)) groups.push(key);
    }
  }
  return groups.flatMap(key => assets[key].filter(item => refSelection(key).includes(item.src))
    .map(item => key === "custom" ? {...item, src:customReferenceUrls.get(item.src), role:"additional space layout, lighting, and materials"} : item));
}
function view(src,name,downloadName=name) {
  $("viewer-img").src = src;
  $("viewer-img").alt = name;
  $("viewer-title").textContent = name;
  $("viewer-download").href = src;
  $("viewer-download").download = downloadName;
  $("viewer").showModal();
}
function renderRefs() {
  $("ref-tabs").replaceChildren();
  $("ref-images").replaceChildren();
  Object.entries(referenceLabels).forEach(([key,label]) => {
    const choice = button(label,"chip",() => {refTab = key; renderRefs(); $("ref-tabs").children[Object.keys(referenceLabels).indexOf(key)].focus();});
    choice.setAttribute("aria-pressed",key === refTab);
    $("ref-tabs").append(choice);
  });
  const selection = refSelection(refTab);
  assets[refTab].forEach(({src,name}) => {
    const card = element("div","ref-card");
    const url = customReferenceUrls.get(src) || src;
    const open = button("","ref-open",() => view(url,name,customReferenceUrls.has(src) ? name : name.replace(/\.[^.]+$/,".jpg")));
    open.setAttribute("aria-label",name + " 확대");
    const img = element("img");
    Object.assign(img,{src:url,alt:name,loading:"lazy"});
    open.append(img);
    const label = element("label","ref-check");
    const check = element("input");
    Object.assign(check,{type:"checkbox",checked:selection.includes(src)});
    check.setAttribute("aria-label",name + " 선택");
    check.addEventListener("change", () => {
      const updated = new Set(refSelection(refTab));
      if (check.checked) updated.add(src);
      else updated.delete(src);
      state.refs[refTab] = [...updated];
      saveState();
      updateRefCount();
      updatePrompt();
    });
    label.append(check);
    card.append(open,label);
    $("ref-images").append(card);
  });
  updateRefCount();
}
function updateRefCount() {
  const count = selectedRefs().length;
  $("copy-chatgpt-images").disabled = count === 0;
  $("chatgpt-selection").textContent = count ? "선택한 레퍼런스 " + count + "장" : "레퍼런스에서 사진을 선택하세요.";
  $("download-refs").disabled = count === 0;
  $("download-refs").textContent = "선택 사진 다운로드 (" + count + ")";
}
function download(url,name) {
  const link=element("a");
  Object.assign(link,{href:url,download:name});
  document.body.append(link);
  link.click();
  link.remove();
}
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i=0;i<8;i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  let centralSize = 0;
  const header = (size, fields) => {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    fields.forEach(([pos,value,width=2]) => width === 4 ? view.setUint32(pos,value,true) : view.setUint16(pos,value,true));
    return bytes;
  };
  for (const {name,bytes} of files) {
    const filename = new TextEncoder().encode(name);
    const crc = crc32(bytes);
    const local = header(30,[[0,0x04034b50,4],[4,20],[6,0x800],[12,33],[14,crc,4],[18,bytes.length,4],[22,bytes.length,4],[26,filename.length]]);
    const index = header(46,[[0,0x02014b50,4],[4,20],[6,20],[8,0x800],[14,33],[16,crc,4],[20,bytes.length,4],[24,bytes.length,4],[28,filename.length],[42,offset,4]]);
    parts.push(local,filename,bytes);
    central.push(index,filename);
    offset += local.length + filename.length + bytes.length;
    centralSize += index.length + filename.length;
  }
  const end = header(22,[[0,0x06054b50,4],[8,files.length],[10,files.length],[12,centralSize,4],[16,offset,4]]);
  return new Blob([...parts,...central,end],{type:"application/zip"});
}
$("download-refs").addEventListener("click", async () => {
  const selected = selectedRefs();
  if (!selected.length) return;
  if (selected.length === 1) {
    download(selected[0].src,selected[0].role ? selected[0].name : selected[0].name.replace(/\.[^.]+$/,".jpg"));
    return;
  }
  $("download-refs").disabled = true;
  try {
    const files = await Promise.all(selected.map(async ({src,name,role}) => {
      const response = await fetch(src);
      if (!response.ok) throw new Error("Reference unavailable");
      return {name:role ? name : name.replace(/\.[^.]+$/,".jpg"),bytes:new Uint8Array(await response.arrayBuffer())};
    }));
    const url = URL.createObjectURL(zip(files));
    download(url,"kochella-references.zip");
    setTimeout(() => URL.revokeObjectURL(url),30000);
  } catch { notify("사진 묶음을 내려받지 못했어요. 사진을 확대하면 한 장씩 저장할 수 있어요."); }
  finally { updateRefCount(); }
});
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify("복사했어요.");
    return true;
  } catch {
    const field = element("textarea");
    field.value = text;
    const dialog = document.querySelector("dialog[open]");
    (dialog || document.body).append(field);
    field.select();
    let success = false;
    try { success = document.execCommand("copy"); } catch {}
    if (success) { field.remove(); notify("복사했어요."); }
    else notify("선택된 글을 직접 복사하세요.");
    return success;
  }
}
async function referenceImage(refs) {
  const images = await Promise.all(refs.map(async ({src}) => {
    const response = await fetch(src);
    if (!response.ok) throw new Error("Reference unavailable");
    return createImageBitmap(await response.blob());
  }));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (images.length === 1) {
    canvas.width = images[0].width;
    canvas.height = images[0].height;
    ctx.drawImage(images[0],0,0);
  } else {
    const columns = Math.min(3,images.length);
    const tile = images.length > 18 ? 320 : 520;
    canvas.width = columns * tile;
    canvas.height = Math.ceil(images.length / columns) * tile;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    images.forEach((img,i) => {
      const x = i % columns * tile;
      const y = Math.floor(i / columns) * tile;
      const scale = Math.min((tile-24)/img.width,(tile-54)/img.height);
      ctx.drawImage(img,x+(tile-img.width*scale)/2,y+40+(tile-54-img.height*scale)/2,img.width*scale,img.height*scale);
      ctx.fillStyle = "#24201c";
      ctx.font = "bold 23px sans-serif";
      ctx.fillText(String(i+1),x+14,y+28);
    });
  }
  images.forEach(img => img.close());
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG unavailable")),"image/png"));
}
$("copy-chatgpt-images").addEventListener("click", async () => {
  const refs = selectedRefs();
  if (!refs.length) return;
  try {
    if (!window.ClipboardItem || !navigator.clipboard?.write) throw new Error("Clipboard unavailable");
    await navigator.clipboard.write([new ClipboardItem({"image/png":referenceImage(refs)})]);
    notify("레퍼런스 사진을 복사했어요. ChatGPT에 붙여넣으세요.");
  } catch { notify("이 브라우저에서 사진 복사를 완료하지 못했어요. 사진을 확대해 이미지 복사를 사용할 수 있어요."); }
});
$("copy-chatgpt-prompt").addEventListener("click", () => copyText($("prompt").value));
$("copy-prompt").addEventListener("click", () => copyText($("prompt").value));
$("reset").addEventListener("click", () => {
  state = structuredClone(defaults);
  draft = null;
  refTab = "product";
  saveState();
  render();
  notify("설정을 초기화했어요.");
});
function render() {renderSettings();renderRefs();updatePrompt();}
window.addEventListener("hashchange",render);

function database() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open("kochella-image-builder",1);
    request.onupgradeneeded = () => request.result.createObjectStore("results",{keyPath:"id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transact(mode, operation) {
  const db = await database();
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction("results",mode);
      const request = operation(tx.objectStore("results"));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error || request.error);
    });
  } finally {db.close();}
}
function resultCategory(item) {
  const settingCategory = item.setting?.split(" · ")[0];
  return item.category || copy.formats.find(([label]) => label === settingCategory)?.[0] || "제품 이미지";
}
function resultRoot(item) {
  const visited = new Set([item.id]);
  while (item.parentId && !visited.has(item.parentId)) {
    const parent = results.find(result => result.id === item.parentId);
    if (!parent) break;
    visited.add(parent.id);
    item = parent;
  }
  return item;
}
function renderComparison() {
  const original = currentRevision;
  const versions = results.filter(item => item !== original && resultRoot(item) === original);
  const selected = versions.find(item => item.id === comparedVersionId) || versions[0];
  comparedVersionId = selected?.id ?? null;
  const picker = $("comparison-versions");
  const labels = new Map([[original.id, "원본"]]);
  [...versions].reverse().forEach((item, index) => labels.set(item.id, "수정본 " + (index + 1)));
  picker.replaceChildren(...versions.map(item => new Option(
    labels.get(item.id) + " · " + (labels.get(item.parentId) || "원본") + "에서 수정", item.id
  )));
  const basePicker = $("revision-base");
  const baseId = labels.has(basePicker.value) ? basePicker.value : original.id;
  basePicker.replaceChildren(...[...labels].map(([id, label]) => new Option(label, id)));
  basePicker.value = baseId;
  renderRevisionBase();
  picker.hidden = versions.length < 2;
  if (selected) picker.value = selected.id;
  const img = $("comparison-image");
  img.hidden = !selected;
  if (selected) img.src = selected.url;
  else img.removeAttribute("src");
  $("comparison-slot").classList.toggle("empty-slot", !selected);
  $("comparison-slot").textContent = selected ? "수정본 추가" : "＋ 수정본 선택 또는 끌어놓기";
  const originalFinal = original.finalId === original.id;
  const revisionFinal = !!selected && original.finalId === selected.id;
  $("confirm-original").disabled = originalFinal;
  $("confirm-original").textContent = originalFinal ? "원본 확정됨" : "원본 확정";
  $("confirm-revision").disabled = !selected || revisionFinal;
  $("confirm-revision").textContent = revisionFinal ? "수정본 확정됨" : "수정본 확정";
}
function revisionBase() {
  return results.find(item => item.id === $("revision-base").value) || currentRevision;
}
function renderRevisionBase() {
  const base = revisionBase();
  const link = $("revision-base-download");
  link.href = base.url;
  link.download = base.name;
}
$("revision-base").addEventListener("change", renderRevisionBase);
async function deleteGalleryResult(original) {
  const images = results.filter(item => resultRoot(item) === original);
  if (!images.length) return;
  const message = images.length === 1
    ? "이 이미지를 결과 갤러리에서 삭제할까요?"
    : "원본과 연결된 수정본 " + (images.length - 1) + "장을 함께 삭제할까요?";
  if (!window.confirm(message + " 삭제 후 복구할 수 없어요.")) return;

  const ids = new Set(images.map(item => item.id));
  try {
    await transact("readwrite", store => {
      for (const image of images.slice(1)) store.delete(image.id);
      return store.delete(images[0].id);
    });
  } catch {
    notify("이미지를 삭제하지 못했어요. 다시 시도해 주세요.");
    return;
  }
  results = results.filter(item => !ids.has(item.id));
  renderGallery();
  images.forEach(item => URL.revokeObjectURL(item.url));
  notify("결과 이미지를 삭제했어요.");
}
function renderGallery() {
  $("gallery").replaceChildren();
  results.filter(item => resultRoot(item) === item).forEach(item => {
    const displayed = results.find(result => result.id === item.finalId) || item;
    const card = element("article","result-card");
    const title = resultCategory(item);
    const open = button("","ref-open",() => view(displayed.url,title,displayed.name));
    open.setAttribute("aria-label",title + " 확대");
    const img = element("img");
    Object.assign(img,{src:displayed.url,alt:title,loading:"lazy"});
    open.append(img);
    const content = element("div","result-content");
    const settings = item.setting === title ? "" : item.setting?.replace(title + " · ", "");
    const label = [item.finalId ? "최종 확정" : "",settings].filter(Boolean).join(" · ");
    const metadata = element("small","",label);
    metadata.title = label;
    content.append(element("strong","",title),metadata);
    const actions = element("div","card-actions");
    actions.append(button("수정 비교","soft",() => {
      currentRevision=item;
      comparedVersionId=item.finalId;
      $("revision-base").replaceChildren();
      $("comparison-status").textContent = "";
      renderComparison();
      $("notes").value = "";
      $("revision-image").src=item.url;
      $("revision").showModal();
    }),button("다운로드","soft",() => download(displayed.url,displayed.name)));
    actions.append(button("삭제","soft",() => deleteGalleryResult(item)));
    content.append(actions);
    card.append(open,content);
    $("gallery").append(card);
  });
}
function currentSetting() {
  const setting = [copy.formats[state.format]?.[0],state.format === 0 ? state.color : copy.spaces[state.space]?.[0],copy.cameras[state.camera]?.[0],copy.filters[state.filter]?.[0]].filter(Boolean).join(" · ") || "기본 설정";
  return setting;
}
$("produce").addEventListener("click", async () => {
  const prompt = $("prompt").value.trim();
  if (!prompt) { $("prompt").focus(); return; }
  if (await copyText(prompt)) $("chatgpt-create").scrollIntoView({block:"start"});
});
async function importFiles(files, parent = null) {
  const root = parent && resultRoot(parent);
  const report = message => {
    if (root && currentRevision === root && $("revision").open) $("comparison-status").textContent = message;
    else notify(message);
  };
  const accepted = [...files].filter(file => /^(image\/(png|jpeg|webp|avif|gif|bmp))$/i.test(file.type));
  if (!accepted.length) {report("PNG, JPEG, WebP, AVIF, GIF 또는 BMP 이미지를 선택하세요.");return;}
  const setting = currentSetting();
  const parentId = parent?.id ?? null;
  const category = parent ? resultCategory(parent) : copy.formats[state.format]?.[0] || "제품 이미지";
  let saved = true;
  const added = [];
  for (const file of accepted) {
    try { const bitmap = await createImageBitmap(file); bitmap.close(); } catch { continue; }
    const item = {id:crypto.randomUUID(),name:file.name,image:file,category,setting:parent?.setting ?? setting,prompt:$("prompt").value,parentId,createdAt:Date.now()};
    try { await transact("readwrite",store => store.put(item)); } catch {saved=false;}
    added.push({...item,url:URL.createObjectURL(file)});
  }
  results.unshift(...added);
  renderGallery();
  if (root && currentRevision === root && added.length) {
    comparedVersionId = added[0].id;
    renderComparison();
    $("revision-base").value = added[0].id;
    renderRevisionBase();
  }
  if (!added.length) report("읽을 수 있는 이미지가 없어요.");
  else report(saved ? added.length + "장 가져왔어요." : "이미지를 열었어요. 브라우저 저장 공간을 사용할 수 없어 새로고침하면 사라질 수 있어요.");
}
$("copy-revision").addEventListener("click", async () => {
  const notes = $("notes").value.trim();
  if (!notes) { $("notes").focus(); notify("수정사항을 입력하세요."); return; }
  const text = "Edit the attached generated image. " + productRule + " " + textureRule + " Preserve everything else unless requested.\n\nRequested changes:\n" + notes;
  if (await copyText(text)) $("comparison-status").textContent = "수정 요청을 복사했어요.";
});
$("comparison-slot").addEventListener("click", () => $("comparison-file").click());
$("comparison-file").addEventListener("change", event => {
  importFiles(event.target.files, revisionBase());
  event.target.value = "";
});
$("comparison-slot").addEventListener("dragover", event => event.preventDefault());
$("comparison-slot").addEventListener("drop", event => {
  event.preventDefault();
  importFiles(event.dataTransfer.files, revisionBase());
});
$("comparison-versions").addEventListener("change", event => {
  comparedVersionId = event.target.value;
  renderComparison();
});
async function confirmComparison(id) {
  const original = currentRevision;
  const {url, ...stored} = original;
  try {
    const {url: previewUrl, ...finalImage} = results.find(item => item.id === id);
    await transact("readwrite", store => {
      if (id !== original.id) store.put(finalImage);
      return store.put({...stored, finalId:id});
    });
    original.finalId = id;
    renderGallery();
    if (currentRevision === original) {
      renderComparison();
      $("comparison-status").textContent = "최종 이미지로 확정했어요.";
    }
  } catch {
    if (currentRevision === original) $("comparison-status").textContent = "최종 선택을 저장하지 못했어요. 다시 눌러주세요.";
  }
}
$("confirm-original").addEventListener("click", () => confirmComparison(currentRevision.id));
$("confirm-revision").addEventListener("click", () => confirmComparison(comparedVersionId));
function openImport() { $("import").click(); }
$("import-button").addEventListener("click", openImport);
$("drop").addEventListener("click", openImport);
$("drop").addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openImport(); }
});
$("import").addEventListener("change", event => {
  importFiles(event.target.files);
  event.target.value = "";
});
$("drop").addEventListener("dragover", event => {event.preventDefault(); $("drop").classList.add("drag");});
$("drop").addEventListener("dragleave", () => $("drop").classList.remove("drag"));
$("drop").addEventListener("drop", event => {
  event.preventDefault();
  $("drop").classList.remove("drag");
  importFiles(event.dataTransfer.files);
});
function addSpaceReference(record) {
  assets.custom.push({src:record.id,name:record.name});
  customReferenceUrls.set(record.id,URL.createObjectURL(record.referenceFile));
}
const spaceInput = element("input");
Object.assign(spaceInput,{type:"file",accept:$("import").accept,multiple:true,hidden:true});
const spaceButton = button("공간 레퍼런스 추가","soft",() => spaceInput.click());
const referenceActions = element("div","prompt-actions");
$("download-refs").before(referenceActions);
referenceActions.append(spaceButton,$("download-refs"),spaceInput);
spaceInput.addEventListener("change", async () => {
  const files = [...spaceInput.files];
  spaceInput.value = "";
  spaceButton.disabled = true;
  let added = 0;
  let failed = 0;
  for (const file of files) {
    try {
      if (!spaceInput.accept.split(",").includes(file.type)) throw new Error("Unsupported image");
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const record = {id:crypto.randomUUID(),name:file.name,referenceFile:file};
      await transact("readwrite",store => store.add(record));
      addSpaceReference(record);
      state.refs.custom = [...refSelection("custom"),record.id];
      added += 1;
    } catch { failed += 1; }
  }
  spaceButton.disabled = false;
  if (added) {
    refTab = "custom";
    saveState();
    render();
  }
  if (files.length) notify((added ? "공간 레퍼런스 " + added + "장을 추가했어요. " : "") +
    (failed ? failed + "장은 읽거나 저장하지 못했어요." : ""));
});
transact("readonly",store => store.getAll()).then(items => {
  items.filter(item => item.referenceFile && !customReferenceUrls.has(item.id)).forEach(addSpaceReference);
  renderRefs();
  updatePrompt();
  const existing = new Set(results.map(item => item.id));
  results.push(...items.filter(item => item.image && !existing.has(item.id) && (item.category || item.name?.normalize("NFC") !== "음.png")).map(item => ({...item,url:URL.createObjectURL(item.image)})));
  results.sort((a,b) => b.createdAt-a.createdAt);
  renderGallery();
}).catch(() => notify("브라우저에서 저장한 결과를 불러올 수 없어요."));
render();
