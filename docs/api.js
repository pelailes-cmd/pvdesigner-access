let project, key, session, storageKey, refreshing;

export async function configure() {
  const response = await fetch("./config.json", {cache:"no-store"});
  if (!response.ok) throw new Error("Could not load the portal configuration.");
  const cfg = await response.json();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) throw new Error("Enter the PV Designer project URL and its public key in docs/config.json to connect this dashboard.");
  project = new URL(cfg.supabaseUrl).origin;
  if (!project.startsWith("https://")) throw new Error("Configure an HTTPS Supabase project URL.");
  key = cfg.supabaseAnonKey;
  storageKey = "pv.seller." + project;
  try { session = JSON.parse(sessionStorage.getItem(storageKey)); } catch { session = null; }
}

export const signedIn = () => Boolean(session?.access_token);
function save(value) {
  session = value;
  if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
  else sessionStorage.removeItem(storageKey);
}

async function post(path, body, token) {
  let response;
  try {
    response = await fetch(project + path, {
      method:"POST", cache:"no-store", redirect:"error", referrerPolicy:"no-referrer",
      headers:{"Content-Type":"application/json", apikey:key, ...(token ? {Authorization:"Bearer " + token} : {})},
      body:JSON.stringify(body)
    });
  } catch { throw new Error("Could not reach the subscription service. Check your connection and try again."); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.code === "PGRST202" ? "Install the PV Designer subscription migration in Supabase to enable this dashboard."
      : data.message || data.msg || data.error_description || "The subscription service is unavailable.";
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return data;
}

async function authenticate(type, body) {
  const value = await post("/auth/v1/token?grant_type=" + type,body);
  if (!value.access_token || !value.refresh_token) throw new Error("Sign-in did not return a seller session.");
  save(value);
}
export const signIn = (email,password) => authenticate("password",{email,password});
export async function signOut() {
  const token = session?.access_token;
  save(null);
  if (token) await post("/auth/v1/logout?scope=local",{},token);
}
function refresh() {
  if (!refreshing) refreshing = authenticate("refresh_token",{refresh_token:session.refresh_token})
    .catch(error => {
      if ([400,401,403].includes(error.status)) save(null);
      throw error;
    }).finally(() => { refreshing = null; });
  return refreshing;
}
export async function rpc(name, body = {}) {
  if (!signedIn()) throw new Error("Sign in to manage subscriptions.");
  if (session.expires_at && session.expires_at * 1000 < Date.now() + 30000) await refresh();
  const call = () => post("/rest/v1/rpc/pv_seller_" + name,body,session.access_token);
  try { return await call(); }
  catch (error) {
    if (error.status !== 401) throw error;
    await refresh();
    return call();
  }
}
