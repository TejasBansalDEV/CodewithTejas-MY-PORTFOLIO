import Link from "next/link";
import { Typed } from "@/components/site/bits";

export const metadata = { title: "Page not found" };
export default function NotFound() {
  return (
    <main className="page"><div className="wrap">
      <h1 className="big"><Typed text="Not here" /></h1>
      <p className="lead">This page may have moved, or never existed. Everything else is still on the desk.</p>
      <p style={{ marginTop: "2rem" }}><Link className="btn" href="/">Back to the desk</Link></p>
    </div></main>
  );
}
