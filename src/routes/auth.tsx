import { useState, type SetStateAction } from "react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { supabase } from "../integrations/supabase/client";
import logo from "../assets/logo_foca.png";
import { formatPhoneBR, isValidWhatsAppBR } from "../lib/phone";

type AuthMode = "login" | "register" | "forgot";

export default function Auth() {
  const [mode, setMode] = useState<AuthMode>("login");

  // Estados Base
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Estados de Cadastro
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [notifyBefore, setNotifyBefore] = useState(true);
  const [notifyOnDay, setNotifyOnDay] = useState(true);
  const [notifyOverdue, setNotifyOverdue] = useState(true);

  const [loading, setLoading] = useState(false);

  const [phoneError, setPhoneError] = useState("");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const switchMode = (newMode: AuthMode) => {
    setMode(newMode);
    setFeedback(null);
    setConfirmPassword("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    const cleanPhone = phone.replace(/\D/g, "");

    // Se o WhatsApp for opcional, mantenha `cleanPhone.length > 0 &&`.
    // Se quiser tornar obrigatório no cadastro, troque por `if (!isValidWhatsAppBR(cleanPhone))`.
    if (cleanPhone.length > 0 && !isValidWhatsAppBR(cleanPhone)) {
      setPhoneError("Digite um WhatsApp válido com DDD e 11 dígitos. Ex: (48) 99126-8854");
      return;
    }

    setPhoneError("");
    e.preventDefault();
    setLoading(true);
    setFeedback(null);

    try {
      if (mode === "register") {
        if (password !== confirmPassword) {
          setFeedback({
            type: "error",
            message: "As senhas não coincidem. Verifique e tente novamente.",
          });
          setLoading(false);
          return;
        }
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone: phone,
              notify_before: notifyBefore,
              notify_on_day: notifyOnDay,
              notify_overdue: notifyOverdue,
            },
          },
        });
        if (error) throw error;

        setMode("login");
        setConfirmPassword("");
        setFeedback({
          type: "success",
          message:
            "Conta criada com sucesso! Verifique seu e-mail para confirmar o cadastro e faça login.",
        });
      } else if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/redefinir-senha`,
        });
        if (error) throw error;
        setFeedback({
          type: "success",
          message:
            "Enviamos um link de recuperação para o seu e-mail. Verifique sua caixa de entrada ou spam.",
        });
      }
    } catch (error: any) {
      setFeedback({
        type: "error",
        message:
          error.message ||
          "Não foi possível completar a solicitação. Tente novamente.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-card p-8 rounded-2xl shadow-(--shadow-elegant) border border-border">
        <div className="flex justify-center mb-5">
          <div className="w-30 h-30 rounded-full overflow-hidden flex items-center justify-center shadow-sm">
            <img
              src={logo}
              alt="Foca no Controle Logo"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold bg-(image:--gradient-primary) bg-clip-text text-transparent mb-2">
            Foca no Controle
          </h1>
          <p className="text-muted-foreground text-sm">
            {mode === "login" && "Bem-vindo"}
            {mode === "register" && "Crie sua conta e assuma o controle."}
            {mode === "forgot" && "Digite seu e-mail para recuperar a senha."}
          </p>
        </div>

        {feedback && (
          <div
            className={`mb-4 p-3.5 rounded-xl text-xs font-medium border animate-in fade-in duration-200 ${feedback.type === "success"
              ? "bg-income/10 text-income border-income/30"
              : "bg-destructive/10 text-destructive border-destructive/30"
              }`}
          >
            {feedback.message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Campos exclusivos do Cadastro */}
          {mode === "register" && (
            <>
              <div className="space-y-2">
                <label className="text-sm font-medium block text-left">
                  Nome completo
                </label>
                <Input
                  type="text"
                  autoComplete="name"
                  placeholder="João Carlos"
                  value={fullName}
                  onChange={(e: { target: { value: SetStateAction<string> } }) =>
                    setFullName(e.target.value)
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  WhatsApp / Telefone
                </label>
                <Input
                  type="tel"
                  inputMode="numeric"
                  maxLength={15}
                  value={phone}
                  onChange={(e) => {
                    setPhone(formatPhoneBR(e.target.value));
                    if (phoneError) setPhoneError("");
                  }}
                  placeholder="(00) 00000-0000"
                  className={phoneError ? "border-destructive focus-visible:ring-destructive" : ""}
                />
                {phoneError && (
                  <p className="text-xs font-medium text-destructive pt-0.5">
                    {phoneError}
                  </p>
                )}
              </div>
            </>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium block text-left">Email</label>
            <Input
              type="email"
              autoComplete="email"
              placeholder="seu@email.com"
              value={email}
              onChange={(e: { target: { value: SetStateAction<string> } }) =>
                setEmail(e.target.value)
              }
              required
            />
          </div>

          {mode !== "forgot" && (
            <div className="space-y-2">
              <label className="text-sm font-medium block text-left">
                Senha
              </label>
              <Input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                placeholder="••••••••"
                value={password}
                onChange={(e: { target: { value: SetStateAction<string> } }) =>
                  setPassword(e.target.value)
                }
                minLength={6}
                required
              />
            </div>
          )}

          {mode === "register" && (
            <div className="space-y-2">
              <label className="text-sm font-medium block text-left">
                Confirmar senha
              </label>
              <Input
                type="password"
                autoComplete="new-password"
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e: { target: { value: SetStateAction<string> } }) =>
                  setConfirmPassword(e.target.value)
                }
                minLength={6}
                required
              />
            </div>
          )}

          {/* Preferências de Notificação - Exclusivas do Cadastro */}
          {mode === "register" && (
            <div className="space-y-3 pt-2">
              <label className="text-sm font-medium block text-left">
                Preferências de Notificação
              </label>
              <div className="space-y-2 bg-background/50 p-4 rounded-xl border border-border">
                <label className="flex items-center gap-3 text-sm text-muted-foreground cursor-pointer hover:text-foreground transition-colors">
                  <input
                    type="checkbox"
                    checked={notifyBefore}
                    onChange={(e) => setNotifyBefore(e.target.checked)}
                    className="w-4 h-4 rounded border-border bg-background accent-primary"
                  />
                  1 dia antes do vencimento
                </label>
                <label className="flex items-center gap-3 text-sm text-muted-foreground cursor-pointer hover:text-foreground transition-colors">
                  <input
                    type="checkbox"
                    checked={notifyOnDay}
                    onChange={(e) => setNotifyOnDay(e.target.checked)}
                    className="w-4 h-4 rounded border-border bg-background accent-primary"
                  />
                  No dia do vencimento
                </label>
                <label className="flex items-center gap-3 text-sm text-muted-foreground cursor-pointer hover:text-foreground transition-colors">
                  <input
                    type="checkbox"
                    checked={notifyOverdue}
                    onChange={(e) => setNotifyOverdue(e.target.checked)}
                    className="w-4 h-4 rounded border-border bg-background accent-primary"
                  />
                  Quando a conta já venceu
                </label>
              </div>
            </div>
          )}

          <Button
            type="submit"
            className="w-full mt-6 cursor-pointer"
            disabled={loading}
          >
            {loading
              ? "Processando..."
              : mode === "login"
                ? "Entrar"
                : mode === "register"
                  ? "Criar conta"
                  : "Enviar link de recuperação"}
          </Button>
        </form>

        <div className="mt-6 text-center space-y-2">
          {mode === "login" ? (
            <>
              <button
                type="button"
                onClick={() => switchMode("register")}
                className="text-sm text-muted-foreground hover:text-primary transition-colors cursor-pointer block w-full"
              >
                Não tem uma conta? Cadastre-se
              </button>
              <button
                type="button"
                onClick={() => switchMode("forgot")}
                className="text-sm text-muted-foreground hover:text-primary transition-colors cursor-pointer block w-full"
              >
                Esqueceu a senha?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="text-sm text-muted-foreground hover:text-primary transition-colors cursor-pointer block w-full"
            >
              Voltar para o login
            </button>
          )}
        </div>
      </div>
    </div>
  );
}