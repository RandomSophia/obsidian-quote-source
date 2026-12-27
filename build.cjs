const fs = require("node:fs");
const read = name => fs.readFileSync(__dirname + "/src/" + name + ".js", "utf8");
const embed = (name, code) => `const ${name} = (() => { const module = {exports:{}};
${code}
return module.exports; })();`;
const marker = 'const core = require("./core");';
const bundle = read("main")
    .replace(marker, () => embed("core", read("core")))
    .replace('const sourceStyle = require("./editor-style");', () => embed("sourceStyle", read("editor-style").replace(marker, "")));
fs.writeFileSync(__dirname + "/main.js", bundle);
