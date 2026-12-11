import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createAccountStore } from "./accounts.ts";
import { createApp } from "./app.ts";
import { makePool } from "./db.ts";
import { InvalidSessionError } from "./identity.ts";
import { runMigrations } from "./migrate.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handleProfile } from "./routes/profile.ts";
import type { RouteHandler } from "./routes/types.ts";

const meKeys = ["id","privy_did","email","handle","display_name","avatar_url","nft_avatar_url","nft_mint","socials","solana_address","role","position","department","title","bio","skills","show_wallet","member_number","created_at","status","lock_reason"].sort();
const projectKeys = ["id","title","result","description","image_url","tags","repo_url","demo_url","sort_order"].sort();

test("Profile and projects persist through authenticated HTTP with PostgreSQL ownership and validation", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const testUrl = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost","127.0.0.1","[::1]"].includes(testUrl.hostname),"Integration setup permits disposable loopback databases only");
  const administrative = makePool();
  const databaseName = `profile_test_${randomUUID().replaceAll("-","")}`;
  await administrative.query(`CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
  testUrl.pathname = `/${databaseName}`;
  const db = makePool(testUrl.toString());
  t.after(async () => {
    try { await db.end(); await administrative.query(`DROP DATABASE ${databaseName}`); }
    finally { await administrative.end(); }
  });
  // Multi-connection transactions need committed fixtures. A separate database
  // prevents them from changing public-directory expectations in parallel files.
  const migration = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase",[
    "db","push",`--remote=${testUrl.toString()}`,"--skip-vault","--yes"
  ],{
    cwd:fileURLToPath(new URL("../../../",import.meta.url)),stdio:["ignore","pipe","pipe"],timeout:90000,
    env:{...process.env,SUPABASE_ACCESS_TOKEN:"",SUPABASE_DB_PASSWORD:"",SUPABASE_PROJECT_REF:"",PGSSLMODE:"disable"}
  });
  assert.equal(migration.status,0,"Canonical CLI migration must initialize the isolated test database");
  await runMigrations(db);
  const accounts = createAccountStore(db);
  const ownerToken = randomUUID(), otherToken = randomUUID();
  const ownerEmail = `profile_${ownerToken}@example.invalid`;
  const owner = await accounts.upsert({did:`did:privy:${ownerToken}`,email:ownerEmail,embeddedSolanaAddress:"verified-wallet",frozen:false});
  const other = await accounts.upsert({did:`did:privy:${otherToken}`,email:null,embeddedSolanaAddress:null,frozen:false});
  const key = ` Hội / Ban ? # ${randomUUID()} `;
  await db.query("INSERT INTO departments(key,name) VALUES($1,$2)",[key,`Team ${randomUUID().slice(0,8)}`]);
  const unmatched: RouteHandler = async () => false;
  const routes = createRouteRegistry({
    profile:handleProfile,publicContent:unmatched,members:unmatched,academy:unmatched,
    adminUsers:unmatched,badges:unmatched,adminCourses:unmatched,playground:unmatched
  });
  // This domain matrix models spaced user actions; burst policy has dedicated HTTP tests.
  let requestTime = 0;
  const server = createServer(createApp(db,{
    accounts,corsOrigins:new Set(),
    identity:{async verify(token) {
      if (![ownerToken,otherToken].includes(token)) throw new InvalidSessionError("Invalid fixture token");
      return {did:`did:privy:${token}`,email:null,embeddedSolanaAddress:null,frozen:false};
    }}
  },{database:db,routes,hardening:{rateLimit:{now:()=>requestTime}}}));
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  async function request(path: string, method = "GET", input?: unknown, token: string | null = ownerToken, raw = false) {
    requestTime += 1000;
    const headers: Record<string,string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (input !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(base+path,{
      method,headers,body:input === undefined ? undefined : raw ? String(input) : JSON.stringify(input),
      signal:AbortSignal.timeout(8000)
    });
    const text = await response.text();
    return {status:response.status,body:text ? JSON.parse(text) : null,text,headers:response.headers};
  }
  let projectId = "";
  try {
    await t.test("GET Me exposes exactly the owner contract and preserves explicit nullable fields", async () => {
      const result = await request("/me");
      assert.equal(result.status,200); assert.deepEqual(Object.keys(result.body).sort(),meKeys);
      assert.equal(result.body.id,owner.id); assert.equal(result.body.email,ownerEmail);
      assert.equal(result.body.solana_address,"verified-wallet"); assert.equal(result.body.show_wallet,false);
      assert.equal(result.body.bio,null); assert.equal(result.body.created_at.endsWith("Z"),true);
      assert.equal(result.headers.get("cache-control"),"no-store");
      await db.query("UPDATE users SET socials=$2::jsonb WHERE id=$1",[owner.id,JSON.stringify({x:"@safe",github:null,telegram:null,website:null,operator_only_field:"hidden"})]);
      const legacy = await request("/me");
      assert.deepEqual(legacy.body.socials,{x:"@safe",github:null,telegram:null,website:null});
      const legacyPatched = await request("/me","PATCH",{title:"Projection check"});
      assert.deepEqual(legacyPatched.body.socials,legacy.body.socials);
      assert.equal((await request("/me","GET",undefined,null)).status,401);
      assert.equal((await request("/me","GET",undefined,"invalid")).status,401);
    });
    await t.test("profile whitelist rejects privilege and identity spoofing without partial changes", async () => {
      for (const field of ["role","position","member_number","privy_did","solana_address","isAdmin","user_id","constructor","__proto__"]) {
        const source = JSON.parse(`{"display_name":"Must not save","${field}":"spoofed"}`);
        const result = await request("/me","PATCH",source);
        assert.equal(result.status,422,field); assert.equal(result.body.error.field,field);
      }
      assert.equal((await request("/me")).body.display_name,null);
      assert.equal((await request("/me","PATCH",{handle:" FEATURED "})).body.error.code,"invalid_handle");
      assert.equal((await request("/me","PATCH",{handle:"ab"})).body.error.code,"invalid_handle");
      assert.equal((await request("/me","PATCH",{display_name:" "})).body.error.code,"invalid_display_name");
      assert.equal((await request("/me","PATCH",{bio:"x".repeat(161)})).body.error.code,"bio_too_long");
      assert.equal((await request("/me","PATCH",{skills:Array(11).fill("Rust")})).body.error.code,"skills_too_many");
      assert.equal((await request("/me","PATCH",{skills:["x".repeat(31)]})).status,422);
      assert.equal((await request("/me","PATCH",{show_wallet:"true"})).status,422);
      assert.equal((await request("/me","PATCH",{avatar_url:"javascript:alert(1)"})).status,422);
      assert.equal((await request("/me","PATCH",{socials:{github:"safe"}})).status,422);
      assert.equal((await request("/me","PATCH",{socials:{x:null,github:null,telegram:null,website:"javascript:alert(1)"}})).status,422);
    });
    await t.test("profile normalization, opaque department, persisted reads and concurrent handles", async () => {
      const handle = `user_${randomUUID().replaceAll("-","").slice(0,12)}`;
      const result = await request("/me","PATCH",{
        display_name:" Nguyễn An ",handle:` ${handle.toUpperCase()} `,department:key,title:"Developer",
        bio:" Hồ sơ thật ",skills:[" Rust ","TypeScript"],show_wallet:true,
        avatar_url:"https://images.example.invalid/avatar.png",
        socials:{x:"@nguyenan",github:"github.com/nguyenan",telegram:null,website:"nguyenan.dev"}
      });
      assert.equal(result.status,200); assert.deepEqual(Object.keys(result.body).sort(),meKeys);
      assert.equal(result.body.handle,handle); assert.equal(result.body.department,key);
      assert.equal(result.body.display_name,"Nguyễn An"); assert.deepEqual(result.body.skills,["Rust","TypeScript"]);
      assert.deepEqual((await request("/me")).body,result.body);
      const unicodeBoundary = await request("/me","PATCH",{display_name:"🙂".repeat(60),bio:"🙂".repeat(160)});
      assert.equal(unicodeBoundary.status,200);
      assert.equal((await request("/me","PATCH",{display_name:"🙂".repeat(61)})).status,422);
      assert.equal((await request("/me","PATCH",{department:"not-a-department"})).body.error.field,"department");
      assert.equal((await request("/me")).body.department,key);
      const shared = `race_${randomUUID().replaceAll("-","").slice(0,12)}`;
      const claims = await Promise.all([
        request("/me","PATCH",{handle:shared}),request("/me","PATCH",{handle:shared},otherToken)
      ]);
      assert.deepEqual(claims.map(claim=>claim.status).sort(),[200,409]);
      const conflict = claims.find(claim=>claim.status===409)!;
      assert.deepEqual(conflict.body,{error:{code:"handle_taken",message:"Handle already taken",field:"handle"}});
      const nullable = await request("/me","PATCH",{avatar_url:null,socials:null,bio:null,title:null});
      assert.equal(nullable.status,200); assert.equal(nullable.body.socials,null); assert.equal(nullable.body.avatar_url,null);
    });
    await t.test("leaving a department clears lead and Media position atomically with audit", async () => {
      await db.query("UPDATE users SET role='member',position='media_lead' WHERE id=$1",[owner.id]);
      await db.query("UPDATE departments SET lead_user_id=$1 WHERE key=$2",[owner.id,key]);
      const ordinaryEdit = await request("/me","PATCH",{bio:"Still Media lead"});
      assert.equal(ordinaryEdit.body.position,"media_lead");
      const result = await request("/me","PATCH",{department:null});
      assert.equal(result.status,200); assert.equal(result.body.department,null);
      assert.equal(result.body.position,null); assert.equal(result.body.role,"member");
      assert.equal((await db.query("SELECT lead_user_id FROM departments WHERE key=$1",[key])).rows[0].lead_user_id,null);
      const audit = await db.query("SELECT table_name,before,after FROM audit_log WHERE actor_user_id=$1 ORDER BY table_name",[owner.id]);
      assert.equal(audit.rowCount,2);
      assert.equal(audit.rows[0].table_name,"departments"); assert.deepEqual(audit.rows[0].after,{lead_user_id:null});
      assert.equal(audit.rows[1].table_name,"users"); assert.deepEqual(audit.rows[1].after,{position:null,department:null});
    });
    await t.test("project create/list/update/order/delete use exact fields and persistent owner scope", async () => {
      assert.deepEqual((await request("/me/projects")).body,[]);
      const created = await request("/me/projects","POST",{title:" First project ",tags:["Rust"],sort_order:0});
      assert.equal(created.status,201); assert.deepEqual(Object.keys(created.body).sort(),projectKeys);
      assert.equal(created.body.title,"First project"); assert.equal(created.body.result,null); assert.equal(created.body.sort_order,0);
      projectId = created.body.id;
      const second = await request("/me/projects","POST",{title:"Second",tags:[]});
      assert.equal(second.status,201); assert.equal(second.body.sort_order,1);
      const updated = await request(`/me/projects/${projectId}`,"PATCH",{result:"Winner",repo_url:"https://github.com/example/project",tags:["Rust","Web"]});
      assert.equal(updated.status,200); assert.equal(updated.body.description,null); assert.deepEqual(updated.body.tags,["Rust","Web"]);
      assert.equal((await request(`/me/projects/${projectId}`,"PATCH",{})).body.result,"Winner");
      const ordered = (await request("/me/projects")).body;
      assert.deepEqual(ordered.map((project:{id:string})=>project.id),[projectId,second.body.id]);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM projects WHERE user_id=$1",[owner.id])).rows[0].n,2);
      const deleted = await request(`/me/projects/${second.body.id}`,"DELETE");
      assert.equal(deleted.status,204); assert.equal(deleted.text,"");
    });
    await t.test("cross-account projects and malformed IDs never read, mutate or reveal ownership", async () => {
      assert.deepEqual((await request("/me/projects","GET",undefined,otherToken)).body,[]);
      for (const method of ["PATCH","DELETE"]) {
        const result = await request(`/me/projects/${projectId}`,method,method==="PATCH"?{title:"Stolen"}:undefined,otherToken);
        assert.equal(result.status,404); assert.equal(result.body.error.code,"not_found");
        assert.equal((await request(`/me/projects/${randomUUID()}`,method,method==="PATCH"?{title:"Missing"}:undefined,otherToken)).status,404);
      }
      for (const id of ["invalid",encodeURIComponent("' OR 1=1 --"),encodeURIComponent("../users")]) {
        assert.equal((await request(`/me/projects/${id}`,"DELETE")).status,404);
      }
      assert.equal((await request("/me/projects")).body[0].title,"First project");
      assert.equal((await request("/me/projects","GET",undefined,null)).status,401);
    });
    await t.test("project field, URL and JSON validation fails without mutation", async () => {
      for (const body of [
        {title:"No tags"},{tags:[]},{title:"",tags:[]},{title:"x".repeat(81),tags:[]},
        {title:"Invalid",tags:Array(7).fill("a")},{title:"Invalid",tags:["x".repeat(25)]},
        {title:"Invalid",tags:[],result:"x".repeat(41)},{title:"Invalid",tags:[],description:"x".repeat(161)},
        {title:"Invalid",tags:[],repo_url:"http://github.com/example"},{title:"Invalid",tags:[],demo_url:"javascript:alert(1)"},
        {title:"Invalid",tags:[],image_url:"data:image/png;base64,abc"},{title:"Invalid",tags:[],sort_order:-1},
        {title:"Invalid",tags:[],sort_order:0.5},{title:"Invalid",tags:[],user_id:other.id}
      ]) assert.equal((await request("/me/projects","POST",body)).status,422);
      assert.equal((await request("/me/projects","POST",[])).status,400);
      assert.equal((await request("/me","PATCH","{broken",ownerToken,true)).status,400);
      assert.equal((await request("/me","PATCH",{bio:"x".repeat(17000)})).status,400);
      assert.equal((await request("/me/projects")).body.length,1);
      const injection = "x',role='member";
      assert.equal((await request(`/me/projects/${projectId}`,"PATCH",{title:injection})).status,200);
      assert.equal((await request("/me/projects")).body[0].title,injection);
      const actual = (await db.query("SELECT role,position FROM users WHERE id=$1",[other.id])).rows[0];
      assert.equal(actual.role,"community"); assert.equal(actual.position,null);
    });
    await t.test("locked users cannot access any of the six owner operations", async () => {
      await db.query("UPDATE users SET status='locked' WHERE id=$1",[other.id]);
      for (const [method,path,body] of [
        ["GET","/me",undefined],["PATCH","/me",{display_name:"Denied"}],
        ["GET","/me/projects",undefined],["POST","/me/projects",{title:"Denied",tags:[]}],
        ["PATCH",`/me/projects/${projectId}`,{title:"Denied"}],["DELETE",`/me/projects/${projectId}`,undefined]
      ] as const) {
        const result = await request(path,method,body,otherToken);
        assert.equal(result.status,403); assert.equal(result.body.error.code,"account_locked");
      }
    });
    await t.test("invalid PostgreSQL Unicode is rejected before mutation with its input field", async () => {
      const before = (await request("/me")).body;
      for (const value of ["bad\u0000value","bad\ud800value","bad\udfffvalue"]) {
        for (const field of ["display_name","handle","avatar_url","department","title","bio"]) {
          const result = await request("/me","PATCH",{[field]:value});
          assert.equal(result.status,422,field); assert.equal(result.body.error.field,field);
        }
        const skills = await request("/me","PATCH",{skills:[value]});
        assert.equal(skills.status,422); assert.equal(skills.body.error.field,"skills");
        for (const field of ["x","github","telegram","website"]) {
          const result = await request("/me","PATCH",{socials:{x:null,github:null,telegram:null,website:null,[field]:value}});
          assert.equal(result.status,422); assert.equal(result.body.error.field,`socials.${field}`);
        }
        for (const field of ["title","result","description","image_url","repo_url","demo_url"]) {
          const result = await request(`/me/projects/${projectId}`,"PATCH",{[field]:value});
          assert.equal(result.status,422,field); assert.equal(result.body.error.field,field);
        }
        const tags = await request("/me/projects","POST",{title:"Must not save",tags:[value]});
        assert.equal(tags.status,422); assert.equal(tags.body.error.field,"tags");
      }
      assert.deepEqual((await request("/me")).body,before);
      assert.equal((await request("/me/projects")).body.length,1);
      assert.equal((await request("/me/projects")).body[0].title,"x',role='member");
    });
  } finally {
    server.closeAllConnections(); server.close(); await once(server,"close");
  }
});
