export interface SendOtpEmailResult {
  delivered: boolean;
  provider: "brevo" | "resend" | "dev_fallback";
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

/**
 * Parses either "Name <email@example.com>" or "email@example.com" into { name, email }.
 */
function parseSenderAddress(raw: string): { name: string; email: string } {
  const match = raw.match(/^\s*([^<]+?)\s*<\s*([^>\s]+)\s*>\s*$/);
  if (match?.[1] && match[2]) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  return { name: "Lorcanights", email: raw.trim() };
}

function buildOtpEmailContent(code: string): { subject: string; html: string; text: string } {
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
  const text = `Seu código único de acesso Lorcanights: ${code} (expira em 10 minutos).`;
  return { subject, html, text };
}

async function sendViaBrevo(
  apiKey: string,
  fromRaw: string,
  toEmail: string,
  content: { subject: string; html: string; text: string },
): Promise<SendOtpEmailResult> {
  const sender = parseSenderAddress(fromRaw);
  const body = JSON.stringify({
    sender: { name: sender.name, email: sender.email },
    to: [{ email: toEmail }],
    subject: content.subject,
    htmlContent: content.html,
    textContent: content.text,
  });

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body,
      });

      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { messageId?: string };
        console.log(
          JSON.stringify({
            level: "info",
            event: "otp_email_sent",
            provider: "brevo",
            emailId: data.messageId ?? null,
            timestamp: new Date().toISOString(),
          }),
        );
        return { delivered: true, provider: "brevo", emailId: data.messageId };
      }

      const shouldRetry =
        (response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES;
      if (shouldRetry) {
        await sleep(getRetryDelayMs(attempt, response.headers.get("retry-after")));
        continue;
      }

      const errorText = await response.text().catch(() => "Unknown Brevo error");
      console.error(
        JSON.stringify({
          level: "error",
          event: "otp_email_failed",
          provider: "brevo",
          status: response.status,
          error: errorText.slice(0, 300),
          timestamp: new Date().toISOString(),
        }),
      );
      return {
        delivered: false,
        provider: "brevo",
        error: `Email provider error (${response.status})`,
      };
    } catch (err) {
      if (attempt < MAX_RETRIES) {
        await sleep(getRetryDelayMs(attempt, null));
        continue;
      }
      return {
        delivered: false,
        provider: "brevo",
        error: err instanceof Error ? err.message : "Network error sending email",
      };
    }
  }

  return { delivered: false, provider: "brevo", error: "Failed to send verification email" };
}

async function sendViaResend(
  apiKey: string,
  fromAddress: string,
  toEmail: string,
  content: { subject: string; html: string; text: string },
  otpId?: string,
): Promise<SendOtpEmailResult> {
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
    subject: content.subject,
    html: content.html,
    text: content.text,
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
            provider: "resend",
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
          provider: "resend",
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

export async function sendOtpEmail(
  env: Env,
  toEmail: string,
  code: string,
  otpId?: string,
): Promise<SendOtpEmailResult> {
  const brevoApiKey = env.BREVO_API_KEY?.trim();
  const resendApiKey = env.RESEND_API_KEY?.trim();
  const content = buildOtpEmailContent(code);

  // 1. Prefer Brevo (works free without a custom domain using a verified Gmail/Outlook sender)
  if (brevoApiKey) {
    const fromEmail = env.EMAIL_FROM?.trim();
    if (!fromEmail) {
      return {
        delivered: false,
        provider: "brevo",
        error: "EMAIL_FROM secret is required when using Brevo (set it to your verified email).",
      };
    }
    return sendViaBrevo(brevoApiKey, fromEmail, toEmail, content);
  }

  // 2. Resend fallback
  if (resendApiKey) {
    const fromAddress = env.EMAIL_FROM?.trim() || "Lorcanights <onboarding@resend.dev>";
    return sendViaResend(resendApiKey, fromAddress, toEmail, content, otpId);
  }

  // 3. Dev/test fallback when no email provider secret is configured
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
