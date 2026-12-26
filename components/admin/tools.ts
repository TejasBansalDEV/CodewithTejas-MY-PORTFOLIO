"use client";
import { uploadPicture } from "@/app/admin/actions";
import { toast } from "@/lib/client/prefs";

/** Runs an admin action and says so if it failed. */
export async function run<T extends { ok: boolean }>(job: Promise<T>, said = ""): Promise<Extract<T, { ok: true }> | null> {
  try {
    const r = await job;
    if (r.ok) {
      if (said) toast(said);
      return r as Extract<T, { ok: true }>;
    }
    toast((r as unknown as { error: string }).error);
  } catch {
    toast(navigator.onLine ? "That did not go through. Try again." : "You are offline. Nothing was sent.");
  }
  return null;
}

/** Asks the Go or Python service. Errors come back as sentences. */
export async function ask<T>(url: string): Promise<T> {
  const r = await fetch(url).catch(() => null);
  if (!r) throw new Error("Could not reach the site. Check your connection.");
  const data = await r.json().catch(() => null);
  // On a laptop the usual reason is simply that Go or Python is not installed.
  if (!data && process.env.NEXT_PUBLIC_LOCAL)
    throw new Error(url.startsWith("/api/github")
      ? "Reading GitHub needs Go on this computer (go.dev). Install it and start again. The live site doesn’t need this."
      : "Reading links needs Python on this computer (python.org). Install it and start again. The live site doesn’t need this.");
  if (!r.ok || !data) throw new Error(data?.error ?? "The service did not answer. Try again in a minute.");
  return data as T;
}

/** Shrinks a photo in the browser first, so pages stay quick to load. */
export async function upload(file: File): Promise<string | null> {
  let out: Blob = file;
  if (file.type !== "image/gif") {
    try {
      const pic = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(pic.width, pic.height));
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(pic.width * k), height: Math.round(pic.height * k) });
      c.getContext("2d")!.drawImage(pic, 0, 0, c.width, c.height);
      const small = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/webp", 0.86));
      if (small && (k < 1 || small.size < file.size || !/^image\/(png|jpeg|webp)$/.test(file.type))) out = small;
    } catch {
      toast("That file could not be read as a picture.");
      return null;
    }
  }
  const form = new FormData();
  form.set("file", new File([out], "picture"));
  return (await run(uploadPicture(form)))?.name ?? null;
}
