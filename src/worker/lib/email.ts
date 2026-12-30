export interface SendOtpEmailResult {
  delivered: boolean;
  provider: "resend" | "dev_fallback";
  emailId?: string;
  error?: string;
}

const MAX_RETRIES = 2;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(attempt: number, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const seconds = Number.parseInt(retryAfterHeader, 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 5000);
    }
  }
  return Math.min(400 * 2 ** attempt, 3000);
}

export async function sendOtpEmail(
  env: Env,
  toEmail: string,
  code: string,
  otpId?: string,
): Promise<SendOtpEmailResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  // Default to Resend's built-in test sender until a custom domain is verified
  const fromAddress = env.EMAIL_FROM?.trim() || "Lorcanights <onboarding@resend.dev>";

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

  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (otpId) {
    headers["Idempotency-Key"] = `otp/${otpId}`;
  }

  const body = JSON.stringify({
    from: fromAddress,
    to: [toEmail],
    subject,
    html,
    text: `Seu código único de acesso Lorcanights: ${code} (expira em 10 minutos).`,
  });

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers,
        body,
      });

      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { id?: string };
        console.log(
          JSON.stringify({
            level: "info",
            event: "otp_email_sent",
            emailId: data.id ?? null,
            timestamp: new Date().toISOString(),
          }),
        );
        return { delivered: true, provider: "resend", emailId: data.id };
      }

      const shouldRetry =
        (response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES;
      if (shouldRetry) {
        await sleep(getRetryDelayMs(attempt, response.headers.get("retry-after")));
        continue;
      }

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
    } catch (err) {
      if (attempt < MAX_RETRIES) {
        await sleep(getRetryDelayMs(attempt, null));
        continue;
      }
      return {
        delivered: false,
        provider: "resend",
        error: err instanceof Error ? err.message : "Network error sending email",
      };
    }
  }

  return { delivered: false, provider: "resend", error: "Failed to send verification email" };
}
