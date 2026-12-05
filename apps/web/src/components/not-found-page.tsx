import { Link } from "@tanstack/react-router";

export function NotFoundPage() {
  return (
    <main className="standalone">
      <title>Page not found · Mudae Watcher</title>
      <p className="standalone__code">404</p>
      <h1 className="standalone__title">This page wandered off</h1>
      <p className="standalone__text">The page you’re looking for doesn’t exist.</p>
      <Link className="button button--primary" to="/">
        Back home
      </Link>
    </main>
  );
}
