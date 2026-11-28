"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">
      <h1 className="font-display text-2xl font-bold">No pudimos cargar la página</h1>
      <p className="mt-2 text-muted">
        Revisá que la base de datos esté levantada y que <code>DATABASE_URL</code> sea correcta. Los detalles quedaron en el log del servidor.
      </p>
      <button type="button" onClick={reset} className="btn-primary mt-6">
        Reintentar
      </button>
    </div>
  );
}
