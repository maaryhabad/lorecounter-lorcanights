// Optional Worker environment secrets & flags
declare global {
  interface Env {
    BREVO_API_KEY?: string;
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    ALLOW_DEV_OTP?: string;
  }
}

export {};
