(function(){
  const SUPABASE_URL = "https://kvvejemdawsehgydyzkt.supabase.co";
  const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt2dmVqZW1kYXdzZWhneWR5emt0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0MDAwMDIsImV4cCI6MjExMTk3NjAwMn0.9H6IQn0hAK-eBDundUrInuCc1Wc_Rj1FmK79cPU1nt8";

  const headers = {
    "apikey": SUPABASE_ANON_KEY,
    "Authorization": "Bearer " + SUPABASE_ANON_KEY,
    "Content-Type": "application/json",
    "Prefer": "resolution=merge-duplicates,return=minimal"
  };

  async function sbFetch(table, method, body, query){
    try{
      const url = SUPABASE_URL + "/rest/v1/" + table + (query ? "?" + query : "");
      const res = await fetch(url, {
        method: method || "GET",
        headers: headers,
        body: body ? JSON.stringify(body) : undefined
      });
      if(!res.ok) return null;
      return method === "GET" ? await res.json() : true;
    }catch(_){
      return null;
    }
  }

  window.LinkoraDB = {
    url: SUPABASE_URL,
    async syncFromCloud(){
      if(typeof db === "undefined") return;
      const [users, projects, apps] = await Promise.all([
        sbFetch("users", "GET", null, "select=*"),
        sbFetch("projects", "GET", null, "select=*"),
        sbFetch("applications", "GET", null, "select=*")
      ]);
      if(Array.isArray(users) && users.length){
        const map = new Map(db.users.map(u=>[u.id, u]));
        users.forEach(u=>map.set(u.id, Object.assign(map.get(u.id)||{}, u)));
        db.users = Array.from(map.values());
      }
      if(Array.isArray(projects) && projects.length){
        const map = new Map(db.projects.map(p=>[p.id, p]));
        projects.forEach(p=>map.set(p.id, Object.assign(map.get(p.id)||{}, p)));
        db.projects = Array.from(map.values());
      }
      if(Array.isArray(apps) && apps.length){
        const map = new Map(db.applications.map(a=>[a.id, a]));
        apps.forEach(a=>map.set(a.id, Object.assign(map.get(a.id)||{}, {
          id: a.id, project: a.project_id, user: a.user_id, role: a.role, message: a.message, status: a.status
        })));
        db.applications = Array.from(map.values());
      }
      if(typeof saveDB === "function") saveDB(true);
    },
    async pushToCloud(){
      if(typeof db === "undefined") return;
      if(db.users && db.users.length){
        await sbFetch("users", "POST", db.users.map(u=>({
          id:u.id, name:u.name, email:u.email, roll:u.roll||"", cls:u.cls||"",
          year:u.year||"", branch:u.branch||"", skills:u.skills||[],
          interests:u.interests||[], roles:u.roles||[], availability:u.availability||"",
          exp:u.exp||"", bio:u.bio||"", portfolio:u.portfolio||[]
        })));
      }
      if(db.projects && db.projects.length){
        await sbFetch("projects", "POST", db.projects.map(p=>({
          id:p.id, title:p.title, tagline:p.tagline||"", description:p.description||"",
          domain:p.domain||"", owner:p.owner||null, size:p.size||4,
          members:p.members||[], roles:p.roles||[], deadline:p.deadline||"", status:p.status||"open"
        })));
      }
    }
  };

  if(typeof window !== "undefined"){
    window.addEventListener("DOMContentLoaded", ()=>{
      window.LinkoraDB.syncFromCloud();
    });
  }
})();
