// Run the actual entrypoint against a disposable output tree and recheck the
// bytes with the supplied kit. No remote calls and no changes to dist/.
import { buildDossier, readGameTree } from "../vendor/makefun-game.ts";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root=fileURLToPath(new URL("../",import.meta.url));
const caps={
  text_max_bytes:163840, screenshots:{ max:4, max_bytes:262144 },
  game_max_files:993, game_max_bytes:50331648, game_path_max_bytes:1000,
};
const dir=mkdtempSync(join(tmpdir(),"northlight-"));
try {
  console.log("Node",process.version);
  execFileSync(process.execPath,["main.ts"], {
    cwd:root, stdio:"inherit", env:{...process.env, MAKEFUN_OUTPUT_DIR:dir},
  });
  const tree=readGameTree(join(dir,"game"),caps);
  assert.equal(tree.count,1);
  const html=readFileSync(join(root,"game/index.html"),"utf8");
  assert.equal(readFileSync(join(dir,"game/index.html"),"utf8"),html);
  assert.equal([...html.matchAll(/<script\b/g)].length,1);
  assert.doesNotMatch(html,/<(link|img|audio|video|source|iframe)\b|https?:|@import|\bfetch\(|\bimport\(/i);
  console.log("PASS 1 offline file, 1 inline script, no external references,",Buffer.byteLength(html),"bytes");
  const actual=readFileSync(join(dir,"dossier.json"));
  assert.ok(actual.equals(Buffer.from(buildDossier(dir,caps))));
  assert.ok(actual.byteLength<=1572864);
  const info=JSON.parse(actual);
  console.log("PASS dossier matches official buildDossier byte for byte,",actual.byteLength,"/ 1572864 B");
  assert.ok(info.text.includes("</html>"));
  console.log("PASS source complete, dossier text",Buffer.byteLength(info.text),"/ 163840 B");
  const shots=readdirSync(join(root,"screenshots")).sort();
  assert.equal(shots.length,4);
  for(const [i,name] of shots.entries()){
    const buf=readFileSync(join(root,"screenshots",name));
    assert.ok(buf.length<=caps.screenshots.max_bytes);
    assert.ok(buf.equals(Buffer.from(info.images[i].base64,"base64")));
    console.log("PASS",name,buf.length,"/ 262144 B");
  }
  assert.equal(shots[info.cover],"aim.jpg");
  console.log("PASS cover",shots[info.cover]);
} finally {
  rmSync(dir,{recursive:true,force:true});
}
