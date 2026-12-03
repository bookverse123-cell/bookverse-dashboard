"use server";

export async function resolveLoginEmail(username: string): Promise<string> {
  const trimmed = username.trim().toLowerCase();
  if (!trimmed) return "";
  if (trimmed.includes("@")) return trimmed;

  const adminUsername = process.env.ADMIN_USERNAME?.trim().toLowerCase();
  if (adminUsername && trimmed === adminUsername) {
    return process.env.ADMIN_EMAIL ?? `${trimmed}@bookverse.in`;
  }

  return `${trimmed}@bookverse.in`;
}
