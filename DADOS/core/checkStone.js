"use strict";
process.env.SOLUTION_WA_BACKEND = "stone";
const backend = require("./waBackend");
backend.installBackend();
const stone = backend.getLibrary();
const redirected = require("@whiskeysockets/baileys");
if (redirected.default !== stone.default) throw new Error("Redirecionamento Stone não funciona.");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const missing = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["conexão", "database", "config", "imagens", "fontes", "tests", "temp"].includes(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.name.endsWith(".js")) {
      const source = fs.readFileSync(file, "utf8");
      const pattern = /(?:const|let|var)\s*\{([^{}]+)\}\s*=\s*require\(\s*["']@whiskeysockets\/baileys["']\s*\)/g;
      for (const match of source.matchAll(pattern)) {
        for (const part of match[1].split(",")) {
          const name = part.trim().split(/\s*[:=]\s*/)[0].trim();
          if (/^[A-Za-z_$][\w$]*$/.test(name) && !(name in stone)) missing.push(path.relative(root, file) + ": " + name);
        }
      }
    }
  }
}
walk(root);
if (missing.length) throw new Error("Exports ausentes na Stone:\n" + missing.join("\n"));
console.log("Stone carregado; redirecionamento e imports desestruturados verificados. Nenhuma conexão iniciada.");
