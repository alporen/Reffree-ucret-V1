import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const INVALID_CREDENTIALS_MSG = "Bilgiler hatalı (kullanıcı adı/e-posta veya şifre yanlış).";

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Yalnızca POST desteklenir." }, 405);
  }

  try {
    const payload = await req.json().catch(() => null);
    const username = typeof payload?.username === "string" ? payload.username.trim().toLowerCase() : "";
    const password = typeof payload?.password === "string" ? payload.password : "";

    if (!username || !password) {
      return jsonResponse({ error: "Kullanıcı adı ve şifre gerekli." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: "Sunucu yapılandırması eksik." }, 500);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Kullanıcı adına karşılık gelen kullanıcı ID'sini yalnızca sunucu içinde bul
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("username", username)
      .maybeSingle();

    if (profileError || !profile?.id) {
      // Hesap varlığını ifşa etme: şifre hatasıyla birebir aynı yanıt
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401);
    }

    const { data: userData, error: userError } = await adminClient.auth.admin.getUserById(profile.id);
    const email = userData?.user?.email;

    if (userError || !email) {
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401);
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
      if (msg.includes("email not confirmed")) {
        return jsonResponse(
          { error: "E-postanızı henüz doğrulamadınız. Gelen kutunuzdaki onay bağlantısına tıklayın." },
          403,
        );
      }
      if (msg.includes("rate limit")) {
        return jsonResponse(
          { error: "Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin." },
          429,
        );
      }
      return jsonResponse({ error: INVALID_CREDENTIALS_MSG }, 401);
    }

    return jsonResponse({
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    });
  } catch {
    return jsonResponse({ error: "Giriş sırasında beklenmeyen bir hata oluştu." }, 500);
  }
});
