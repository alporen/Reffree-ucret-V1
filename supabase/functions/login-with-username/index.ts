import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://reffreeucretv1.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
];

const USERNAME_RE = /^[a-z0-9_çğıöşü.-]{3,24}$/;
const MAX_PASSWORD_LEN = 256;
const MIN_FAILURE_MS = 450;
const FAILURE_JITTER_MS = 80;

const RATE_WINDOW_SECONDS = 900; // 15 dakika
const MAX_ATTEMPTS_PER_IP = 15;
const MAX_ATTEMPTS_PER_USER = 8;

// Hesap varlığını veya doğrulama durumunu ifşa etmeyen tek tip hata mesajı
const INVALID_CREDENTIALS_MSG = "Bilgiler hatalı veya e-posta adresiniz henüz doğrulanmamış.";
const RATE_LIMIT_MSG = "Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar deneyin.";

function getAllowedOrigins(): Set<string> {
  const raw = Deno.env.get("ALLOWED_ORIGINS");
  if (!raw || !raw.trim()) {
    return new Set(DEFAULT_ALLOWED_ORIGINS);
  }
  const origins = raw
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return new Set(origins.length > 0 ? origins : DEFAULT_ALLOWED_ORIGINS);
}

function buildCorsHeaders(origin: string | null, allowed: Set<string>): Record<string, string> | null {
  if (!origin) {
    return {
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    };
  }
  const normalized = origin.trim().replace(/\/+$/, "");
  if (!allowed.has(normalized)) {
    return null;
  }
  return {
    "Access-Control-Allow-Origin": normalized,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  corsHeaders: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Pragma": "no-cache",
    },
  });
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function padFailureDelay(startedAt: number): Promise<void> {
  const elapsed = performance.now() - startedAt;
  const target = MIN_FAILURE_MS + Math.floor(Math.random() * FAILURE_JITTER_MS);
  const remaining = target - elapsed;
  if (remaining > 0) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
}

Deno.serve(async (req: Request) => {
  const allowedOrigins = getAllowedOrigins();
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin, allowedOrigins);

  if (corsHeaders === null) {
    return jsonResponse({ error: "Bu kaynaktan erişime izin verilmiyor." }, 403);
  }

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Yalnızca POST desteklenir." }, 405, corsHeaders);
  }

  const startedAt = performance.now();

  try {
    const payload = await req.json().catch(() => null);
    const username = typeof payload?.username === "string" ? payload.username.trim().toLowerCase() : "";
    const password = typeof payload?.password === "string" ? payload.password : "";

    if (!username || !password) {
      return jsonResponse({ error: "Kullanıcı adı ve şifre gerekli." }, 400, corsHeaders);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: "Sunucu yapılandırması eksik." }, 500, corsHeaders);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Hız sınırlama: kullanıcı varlığı kontrolünden ÖNCE çalışır (enumeration engeli)
    const clientIp = extractClientIp(req);
    const [ipHash, userHash] = await Promise.all([
      sha256Hex(`ip:${clientIp}`),
      sha256Hex(`user:${username.slice(0, 64)}`),
    ]);

    const [ipLimit, userLimit] = await Promise.all([
      adminClient.rpc("check_login_rate_limit", {
        p_key_hash: ipHash,
        p_max_attempts: MAX_ATTEMPTS_PER_IP,
        p_window_seconds: RATE_WINDOW_SECONDS,
      }),
      adminClient.rpc("check_login_rate_limit", {
        p_key_hash: userHash,
        p_max_attempts: MAX_ATTEMPTS_PER_USER,
        p_window_seconds: RATE_WINDOW_SECONDS,
      }),
    ]);

    if (ipLimit.data === false || userLimit.data === false) {
      return jsonResponse({ error: RATE_LIMIT_MSG }, 429, corsHeaders);
    }

    // Format / uzunluk kontrolü (geçersizse sabit süreli 401 dön)
    if (!USERNAME_RE.test(username) || password.length > MAX_PASSWORD_LEN) {
      await padFailureDelay(startedAt);
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401, corsHeaders);
    }

    // Kullanıcı adına karşılık gelen kullanıcı ID'sini yalnızca sunucu içinde bul
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("username", username)
      .maybeSingle();

    if (profileError || !profile?.id) {
      await padFailureDelay(startedAt);
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401, corsHeaders);
    }

    const { data: userData, error: userError } = await adminClient.auth.admin.getUserById(profile.id);
    const email = userData?.user?.email;

    if (userError || !email) {
      await padFailureDelay(startedAt);
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401, corsHeaders);
    }

    // E-postayı dışarıya dönmeden doğrudan sunucu tarafında oturum aç
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError || !signInData.session) {
      const msg = (signInError?.message ?? "").toLowerCase();
      if (msg.includes("rate limit")) {
        return jsonResponse({ error: RATE_LIMIT_MSG }, 429, corsHeaders);
      }
      await padFailureDelay(startedAt);
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401, corsHeaders);
    }

    return jsonResponse(
      {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
      },
      200,
      corsHeaders,
    );
  } catch {
    return jsonResponse({ error: "Giriş sırasında beklenmeyen bir hata oluştu." }, 500, corsHeaders);
  }
});
