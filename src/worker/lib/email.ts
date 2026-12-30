export interface SendOtpEmailResult {
  delivered: boolean;
  provider: "resend" | "dev_fallback";
  error?: string;
}

export async function sendOtpEmail(
  env: Env,
  toEmail: string,
  code: string,
): Promise<SendOtpEmailResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  const fromAddress = env.EMAIL_FROM?.trim() || "Lorcanights <noreply@lorcanights.app>";

  if (!apiKey) {
    console.log(
      JSON.stringify({
        level: "info",
        event: "otp_email_dev_fallback",
        to: toEmail,
        timestamp: new Date().toISOString(),
      }),
    );
    return { delivered: false, provider: "dev_fallback" };
  }

  const subject = `Seu código de acesso Lorcanights: ${code}`;
  const html = `
    <div style="font-family: Inter, system-ui, sans-serif; background: #070a12; color: #f1f5f9; padding: 32px; border-radius: 16px; max-width: 480px; margin: 0 auto;">
      <h1 style="color: #f8d87c; font-size: 22px; margin: 0 0 12px;">Lorcanights Lore Counter</h1>
      <p style="color: #cbd5e1; font-size: 14px; line-height: 1.5; margin: 0 0 20px;">
        Use a senha única abaixo para entrar na sua conta. Ela expira em 10 minutos e só pode ser usada uma vez.
      </p>
      <div style="background: #101626; border: 1px solid rgba(229, 179, 75, 0.45); border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 20px;">
        <span style="font-family: monospace; font-size: 34px; font-weight: 700; letter-spacing: 0.25em; color: #f8d87c;">${code}</span>
      </div>
      <p style="color: #94a3b8; font-size: 12px; margin: 0;">
        Se você não solicitou este código, pode ignorar este email com segurança.
      </p>
    </div>
  `.trim();

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [toEmail],
        subject,
        html,
        text: `Seu código único de acesso Lorcanights: ${code} (expira em 10 minutos).`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown Resend error");
      console.error(
        JSON.stringify({
          level: "error",
          event: "otp_email_failed",
          status: response.status,
          error: errorText.slice(0, 300),
          timestamp: new Date().toISOString(),
        }),
      );
      return {
        delivered: false,
        provider: "resend",
        error: `Email provider error (${response.status})`,
      };
    }

    return { delivered: true, provider: "resend" };
  } catch (err) {
    return {
      delivered: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Network error sending email",
    };
  }
}
