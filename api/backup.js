
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (!["GET", "POST"].includes(req.method)) {
    return res.status(405).json({ error: "Gecersiz istek" });
  }

  const token = process.env.GITHUB_BACKUP_TOKEN;
  const supabaseUrl = "https://ypahrgcfokdmneheppih.supabase.co";
  const supabaseKey = "sb_publishable__yRMSLMPjfawqWlmaf-_UQ_JbvagkK2";
  const authorization = req.headers.authorization || "";

  if (!token) {
    return res.status(503).json({ error: "Yedekleme baglantisi eksik" });
  }

  if (!authorization.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Oturum gerekli" });
  }

  try {
    const headers = {
      apikey: supabaseKey,
      Authorization: authorization
    };

    const authResponse = await fetch(
      `${supabaseUrl}/auth/v1/user`,
      { headers }
    );

    if (!authResponse.ok) {
      return res.status(401).json({ error: "Gecersiz oturum" });
    }

    const user = await authResponse.json();

    const roleResponse = await fetch(
      `${supabaseUrl}/rest/v1/staff_profiles?user_id=eq.${encodeURIComponent(user.id)}&select=role`,
      { headers }
    );

    if (!roleResponse.ok) {
      return res.status(403).json({ error: "Yetki dogrulanamadi" });
    }

    const profiles = await roleResponse.json();

    if (profiles.length !== 1 || profiles[0].role !== "admin") {
      return res.status(403).json({ error: "Yonetici yetkisi gerekli" });
    }

    const base = "https://api.github.com/repos/canberkbaykal/kedimin-oteli-backup/actions/workflows/backup.yml";

    const githubHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "Kedimin-Oteli"
    };

    if (req.method === "GET") {
      const response = await fetch(
        `${base}/runs?per_page=30`,
        { headers: githubHeaders }
      );

      if (!response.ok) {
        return res.status(502).json({ error: "GitHub baglanti hatasi" });
      }

      const data = await response.json();

      const runs = data.workflow_runs.map(run => ({
        id: run.id,
        number: run.run_number,
        status: run.status,
        conclusion: run.conclusion,
        created_at: run.created_at,
        updated_at: run.updated_at,
        event: run.event
      }));

      return res.status(200).json({
  runs,
  token_expires_at: process.env.GITHUB_BACKUP_TOKEN_EXPIRES_AT || null
});
    }

    const check = await fetch(
      `${base}/runs?per_page=10`,
      { headers: githubHeaders }
    );

    if (!check.ok) {
      return res.status(502).json({ error: "Yedekleme kontrol edilemedi" });
    }

    const recent = await check.json();

    if (recent.workflow_runs.some(run => run.status !== "completed")) {
      return res.status(409).json({ error: "Zaten devam eden yedekleme var" });
    }

    const response = await fetch(
      `${base}/dispatches`,
      {
        method: "POST",
        headers: githubHeaders,
        body: JSON.stringify({ ref: "main" })
      }
    );

    if (!response.ok) {
      return res.status(502).json({ error: "Yedekleme baslatilamadi" });
    }

    return res.status(202).json({
      message: "Yedekleme istegi gonderildi"
    });

  } catch {
    return res.status(500).json({
      error: "Sunucu baglanti hatasi"
    });
  }
};
