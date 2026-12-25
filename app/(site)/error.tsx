"use client";
export default function Problem({ reset }: { reset: () => void }) {
  return (
    <div className="page"><div className="wrap">
      <h1 className="big">Spilled coffee</h1>
      <p className="lead">Something went wrong while loading this page. Trying again usually fixes it.</p>
      <p style={{ marginTop: "2rem" }}><button className="btn" onClick={reset}>Try again</button></p>
    </div></div>
  );
}
