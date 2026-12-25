import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login";
import { isAdmin } from "@/lib/auth";
import "../admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
export default async function Login() {
  if (await isAdmin()) redirect("/admin");
  return <main className="door"><LoginForm /></main>;
}
