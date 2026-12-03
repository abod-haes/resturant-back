import assert from "node:assert/strict";
import {test} from "node:test";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const script=fileURLToPath(new URL("../../scripts/seed-kahraman.mjs",import.meta.url));
function invoke(mode,overrides={}){
 const env={...process.env,DATABASE_URL:"postgresql://invalid:invalid@127.0.0.1:1/isolated_test",APP_ENV:"staging",MEDIA_S3_BUCKET:"isolated-test",SEED_KAHRAMAN_CONFIRM:"",SEED_KAHRAMAN_BACKUP_CONFIRMED:"",SEED_KAHRAMAN_OWNER_PASSWORD:"",...overrides};
 const result=spawnSync(process.execPath,[script,mode],{env,encoding:"utf8",timeout:10000});
 assert.ifError(result.error);assert.equal(result.status,1);return result.stderr;
}
test("apply refuses missing explicit confirmation before database connection",()=>assert.match(invoke("--apply"),/explicit clone and backup confirmation/));
test("apply refuses missing backup confirmation",()=>assert.match(invoke("--apply",{SEED_KAHRAMAN_CONFIRM:"CLONE_JUBRAN_TO_KAHRAMAN"}),/backup confirmation/));
test("apply refuses short password",()=>assert.match(invoke("--apply",{SEED_KAHRAMAN_CONFIRM:"CLONE_JUBRAN_TO_KAHRAMAN",SEED_KAHRAMAN_BACKUP_CONFIRMED:"yes",SEED_KAHRAMAN_OWNER_PASSWORD:"short"}),/12–128 characters/));
test("dry run refuses non-isolated bucket",()=>assert.match(invoke("--dry-run",{SEED_KAHRAMAN_CONFIRM:"ISOLATED_DATABASE_AND_STORAGE",MEDIA_S3_BUCKET:"production"}),/isolated staging/));
test("unknown command fails closed",()=>assert.match(invoke("--unknown"),/Supported modes/));
