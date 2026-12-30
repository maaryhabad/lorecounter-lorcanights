// Optional Worker environment secrets & flags
declare global {
  interface Env {
    RESEND_API_KEY?: string;
    EMAIL_FROM?: string;
    ALLOW_DEV_OTP?: string;
  }
}

export {};
