const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = process.cwd();
const backup = "C:/Users/Administrator/tarkov-json-backup-20261202-142341";
const dataDir = path.join(root, "public", "data");
const imageDir = path.join(root, "public", "images");

const iconFields = [
  "iconLink", "iconLinkFallback",
  "gridImageLink", "gridImageLinkFallback",
  "image512pxLink", "inspectImageLink",
  "image8xLink", "imageLink", "imageLinkFallback"
];

const largeFields = [
  "image512pxLink", "inspectImageLink",
  "baseImageLink", "imageLink", "imageLinkFallback",
  "gridImageLink", "gridImageLinkFallback",
  "iconLink", "iconLinkFallback", "image8xLink"
];

function localPath(url) {
  if (typeof url !== "string" || !url.startsWith("https://assets.tarkov.dev/")) {
    return null;
  }

  const extension = path.extname(new URL(url).pathname) || ".webp";
  const hash = crypto.createHash("sha256").update(url, "utf8")
    .digest("hex").slice(0, 20).toLowerCase();

  const filename = hash + extension;
  return fs.existsSync(path.join(imageDir, filename))
    ? "/tarkov-builds/images/" + filename
    : null;
}

function localize(item, fields) {
  for (const field of fields) {
    const result = localPath(item[field]);
    if (result) {
      item[field] = result;
      return true;
    }
  }
  return false;
}

const weaponsPath = path.join(backup, "weapons.json");
const modsPath = path.join(backup, "mods.json");

const weapons = JSON.parse(fs.readFileSync(weaponsPath, "utf8"));
const mods = JSON.parse(fs.readFileSync(modsPath, "utf8"));

if (!Array.isArray(weapons) || weapons.length !== 172) {
  throw new Error("Резервный weapons.json имеет неожиданную структуру.");
}
if (!Array.isArray(mods) || mods.length !== 2314) {
  throw new Error("Резервный mods.json имеет неожиданную структуру.");
}

let weaponIcons = 0;
let weaponLarge = 0;
let modIcons = 0;

for (const item of weapons) {
  if (localize(item, iconFields)) weaponIcons++;
  if (localize(item, largeFields)) weaponLarge++;
}

for (const item of mods) {
  if (localize(item, iconFields)) modIcons++;
}

const outputs = [
  ["weapons.json", weapons],
  ["mods.json", mods]
];

for (const [filename, data] of outputs) {
  const target = path.join(dataDir, filename);
  const temp = target + ".repair.tmp";
  fs.writeFileSync(temp, JSON.stringify(data), "utf8");
  fs.renameSync(temp, target);
}

console.log("Восстановление завершено.");
console.log("Оружие — иконки:", weaponIcons, "/ 172");
console.log("Оружие — крупные изображения:", weaponLarge, "/ 172");
console.log("Модули — иконки:", modIcons, "/ 2314");
console.log("Всего локализовано:", weaponIcons + weaponLarge + modIcons);
console.log("Формат JSON: массивы восстановлены.");
