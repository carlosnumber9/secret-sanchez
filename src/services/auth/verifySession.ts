type SessionError = { status?: number; name?: string } | null;
type VerifiedUser = { id: string; email?: string };
type AuthVerifier = {
  getUser(): Promise<{ data: { user: VerifiedUser | null }; error: SessionError }>;
  getClaims(): Promise<{ data: { claims: { sub?: unknown; email?: unknown } } | null; error: SessionError }>;
};

export async function verifySession(auth: AuthVerifier, method: string) {
  if (method !== "GET" && method !== "HEAD") return auth.getUser();
  const { data, error } = await auth.getClaims();
  const subject = data?.claims.sub;
  const user = !error && typeof subject === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(subject)
    ? { id: subject, email: typeof data?.claims.email === "string" ? data.claims.email : undefined }
    : null;
  return { data: { user }, error };
}
