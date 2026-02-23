"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type User = {
  id: string;
  email: string;
  name: string | null;
};

type Translation = {
  id: string;
  sourceFileName: string;
  status: "PENDING" | "COMPLETED" | "FAILED";
  sourceWordCount: number;
  translatedWordCount: number | null;
  createdAt: string;
  errorMessage: string | null;
};

export default function Home() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [translations, setTranslations] = useState<Translation[]>([]);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const greeting = useMemo(() => user?.name || user?.email || "Usuario", [user]);

  const refreshTranslations = useCallback(async () => {
    const response = await fetch("/api/translations");
    if (!response.ok) {
      return;
    }
    const data = await response.json();
    setTranslations(data.translations ?? []);
  }, []);

  const refreshSession = useCallback(async () => {
    setLoading(true);
    const response = await fetch("/api/auth/me");
    const data = await response.json();
    if (data.user) {
      setUser(data.user);
      await refreshTranslations();
    } else {
      setUser(null);
      setTranslations([]);
    }
    setLoading(false);
  }, [refreshTranslations]);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      void refreshSession();
    }, 0);

    return () => window.clearTimeout(timerId);
  }, [refreshSession]);

  async function onAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);

    const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: mode === "register" ? name : undefined,
        email,
        password,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error ?? "Authentication error");
      setSubmitting(false);
      return;
    }

    setUser(data.user);
    setPassword("");
    setMessage(mode === "login" ? "Inicio de sesión exitoso." : "Cuenta creada correctamente.");
    await refreshTranslations();
    setSubmitting(false);
  }

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setTranslations([]);
    setMessage("Sesión cerrada.");
  }

  async function onTranslate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile) {
      setMessage("Selecciona un archivo .docx primero.");
      return;
    }

    setTranslating(true);
    setMessage(null);

    const formData = new FormData();
    formData.append("file", selectedFile);

    const response = await fetch("/api/translate", {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (!response.ok) {
      setMessage(data.error ?? "No fue posible traducir el archivo.");
      setTranslating(false);
      return;
    }

    setMessage("Traducción finalizada. Puedes descargarla desde el historial.");
    setSelectedFile(null);
    await refreshTranslations();
    setTranslating(false);
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold">Sistema TAU - Traducción Inteligente</h1>
          <p className="mt-2 text-sm text-slate-600">
            Plataforma institucional para traducir documentos TAU de Word usando GPT OSS 120B con
            persistencia en Neon (PostgreSQL).
          </p>
        </section>

        {message ? (
          <p className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">{message}</p>
        ) : null}

        {loading ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6">Cargando...</section>
        ) : null}

        {!loading && !user ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex gap-2">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-md px-3 py-2 text-sm ${
                  mode === "login" ? "bg-slate-900 text-white" : "bg-slate-100"
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-md px-3 py-2 text-sm ${
                  mode === "register" ? "bg-slate-900 text-white" : "bg-slate-100"
                }`}
              >
                Registrarse
              </button>
            </div>

            <form className="grid gap-3" onSubmit={onAuthSubmit}>
              {mode === "register" ? (
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="rounded-md border border-slate-300 px-3 py-2"
                  placeholder="Nombre"
                />
              ) : null}
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2"
                placeholder="Correo institucional"
                required
              />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2"
                placeholder="Contraseña"
                minLength={8}
                required
              />
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
              >
                {submitting ? "Procesando..." : mode === "login" ? "Entrar" : "Crear cuenta"}
              </button>
            </form>
          </section>
        ) : null}

        {!loading && user ? (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Bienvenido, {greeting}</h2>
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  Cerrar sesión
                </button>
              </div>

              <form className="grid gap-3" onSubmit={onTranslate}>
                <input
                  type="file"
                  accept=".docx"
                  onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
                  className="rounded-md border border-slate-300 px-3 py-2"
                  required
                />
                <p className="text-xs text-slate-500">
                  Archivo permitido: .docx. Tamaño máximo recomendado: 12MB.
                </p>
                <button
                  type="submit"
                  disabled={translating}
                  className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {translating ? "Traduciendo..." : "Traducir documento"}
                </button>
              </form>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-3 text-lg font-semibold">Historial</h3>
              {translations.length === 0 ? (
                <p className="text-sm text-slate-600">Todavía no hay traducciones.</p>
              ) : (
                <div className="space-y-3">
                  {translations.map((translation) => (
                    <article
                      key={translation.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="min-w-[240px] flex-1">
                        <p className="text-sm font-medium">{translation.sourceFileName}</p>
                        <p className="text-xs text-slate-500">
                          Estado: {translation.status} | Origen: {translation.sourceWordCount} palabras
                          {translation.translatedWordCount
                            ? ` | Traducción: ${translation.translatedWordCount} palabras`
                            : ""}
                        </p>
                        {translation.errorMessage ? (
                          <p className="text-xs text-red-600">{translation.errorMessage}</p>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2">
                        <p className="text-xs text-slate-500">
                          {new Date(translation.createdAt).toLocaleString()}
                        </p>
                        <button
                          type="button"
                          disabled={translation.status !== "COMPLETED"}
                          onClick={() => {
                            window.location.href = `/api/translations/${translation.id}/download`;
                          }}
                          className="rounded-md border border-slate-300 px-3 py-2 text-xs disabled:opacity-40"
                        >
                          Descargar .docx
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
