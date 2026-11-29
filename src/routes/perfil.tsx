import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, Check, Copy, LogOut, RefreshCw, User, Users } from "lucide-react";
import { supabase } from "../integrations/supabase/client";
import { useAuth } from "../hooks/use-auth";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
import { subscribeToPushNotifications } from "../lib/pushNotifications";


interface WorkspaceMember {
  user_id: string;
  full_name: string;
  email: string;
  role: string;
}

interface WorkspaceInfo {
  id: string;
  name: string;
  invite_code: string;
  members: WorkspaceMember[];
}


export default function Perfil() {

  function formatPhoneBR(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 11);

    if (digits.length === 0) return "";
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }

  // Exige 11 dígitos: DDD válido (sem 0) + dígito 9 + 8 dígitos
  function isValidWhatsAppBR(cleanPhone: string) {
    return /^[1-9]{2}9\d{8}$/.test(cleanPhone);
  }

  const EMAIL_FREQUENCIES = [
    { value: "on_day", label: "Apenas no dia do vencimento" },
    { value: "1_day_before", label: "1 dia antes e no dia do vencimento" },
    { value: "2_days_before", label: "2 dias antes, 1 dia antes e no dia (padrão)" },
    { value: "3_days_before", label: "3 dias antes e no dia do vencimento" },
    { value: "weekly", label: "Resumo semanal (toda segunda-feira)" },
  ];
  const [emailFrequency, setEmailFrequency] = useState("2_days_before");

  const [phoneError, setPhoneError] = useState("");

  const { user } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyCsv, setNotifyCsv] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");

  useEffect(() => {
    if (!user) return;

    const fetchProfile = async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, phone, notify_email, notify_csv, email_frequency")
        .eq("id", user.id)
        .single();

      if (!error && data) {
        setFullName(data.full_name || "");
        setPhone(formatPhoneBR(data.phone || ""));
        setNotifyEmail(data.notify_email ?? true);
        setNotifyCsv(data.notify_csv ?? true);
        setEmailFrequency(data.email_frequency || "2_days_before");
      }
      setLoading(false);
    };

    fetchProfile();
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length > 0 && !isValidWhatsAppBR(cleanPhone)) {
      setPhoneError("Digite um WhatsApp válido");
      return;
    }

    setPhoneError("");
    setSaving(true);
    setSavedMessage("");

    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: fullName.trim(),
        phone: cleanPhone,
        notify_email: notifyEmail,
        notify_csv: notifyCsv,
        email_frequency: emailFrequency,
      })
      .eq("id", user.id);

    setSaving(false);

    if (error) {
      console.error("Erro ao atualizar perfil:", error);
      alert("Erro ao salvar alterações.");
      return;
    }

    setSavedMessage("Alterações salvas com sucesso!");
    setTimeout(() => setSavedMessage(""), 3000);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate("/auth");
  };

  const [pushLoading, setPushLoading] = useState(false);
  const [pushMessage, setPushMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const handleEnablePush = async () => {
    setPushLoading(true);
    setPushMessage(null);
    try {
      await subscribeToPushNotifications();
      setPushMessage({
        type: "success",
        text: "Alertas ativados neste aparelho com sucesso!",
      });
    } catch (err: any) {
      setPushMessage({
        type: "error",
        text: err.message || "Não foi possível ativar as notificações.",
      });
    } finally {
      setPushLoading(false);
    }
  };

  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [wsLoading, setWsLoading] = useState(false);
  const [wsMessage, setWsMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchWorkspace = async () => {
    const { data, error } = await supabase.rpc("get_my_workspace_info");
    if (!error && data) {
      setWorkspace(data as WorkspaceInfo);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchWorkspace();
  }, [user]);

  const handleCopyCode = async () => {
    if (!workspace?.invite_code) return;
    await navigator.clipboard.writeText(workspace.invite_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRegenerateCode = async () => {
    setWsLoading(true);
    setWsMessage(null);
    const { error } = await supabase.rpc("regenerate_invite_code");
    if (error) {
      setWsMessage({ type: "error", text: error.message });
    } else {
      await fetchWorkspace();
      setWsMessage({ type: "success", text: "Novo código gerado!" });
    }
    setWsLoading(false);
  };

  const handleJoinWorkspace = async () => {
    if (!inviteCodeInput.trim()) return;
    const confirmed = window.confirm(
      "Ao entrar neste espaço, você passará a visualizar e editar os dados compartilhados dele. Deseja continuar?"
    );
    if (!confirmed) return;

    setWsLoading(true);
    setWsMessage(null);
    const { error } = await supabase.rpc("join_workspace_by_code", {
      p_code: inviteCodeInput.trim(),
    });

    if (error) {
      setWsMessage({ type: "error", text: error.message });
    } else {
      setInviteCodeInput("");
      await fetchWorkspace();
      setWsMessage({
        type: "success",
        text: "Você entrou no espaço compartilhado!",
      });
    }
    setWsLoading(false);
  };

  const handleLeaveWorkspace = async () => {
    const confirmed = window.confirm(
      "Deseja sair deste espaço compartilhado e voltar para um espaço individual?"
    );
    if (!confirmed) return;

    setWsLoading(true);
    setWsMessage(null);
    const { error } = await supabase.rpc("leave_shared_workspace");

    if (error) {
      setWsMessage({ type: "error", text: error.message });
    } else {
      await fetchWorkspace();
      setWsMessage({
        type: "success",
        text: "Você voltou para um espaço individual.",
      });
    }
    setWsLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-8 animate-in fade-in duration-300">
      <div className="w-full max-w-2xl space-y-6">
        {/* Topo: Voltar e Sair */}
        <header className="flex items-center justify-between px-2">
          <Link
            to="/"
            className="flex items-center gap-2 text-sm font-medium text-foreground hover:text-foreground/80 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center gap-2 text-sm font-medium text-destructive hover:text-destructive/80 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </header>

        {/* Card Principal */}
        <form
          onSubmit={handleSave}
          className="bg-card/40 rounded-3xl border border-border/50 p-6 sm:p-8 space-y-6 shadow-sm"
        >
          {/* Cabeçalho do Perfil */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-primary/30 flex items-center justify-center text-foreground shrink-0">
              <User className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground leading-tight">
                Meu perfil
              </h1>
              <p className="text-sm text-muted-foreground">
                {user?.email || ""}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Carregando dados do perfil...
            </div>
          ) : (
            <div className="space-y-5">
              {/* Nome */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  Nome
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="bg-background/60 rounded-xl h-11"
                />
              </div>

              {/* WhatsApp */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">
                  WhatsApp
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
                  placeholder="(48) 99999-9999"
                  className={`bg-background/60 rounded-xl h-11 ${phoneError ? "border-destructive focus-visible:ring-destructive" : ""
                    }`}
                />
                {phoneError ? (
                  <p className="text-xs font-medium text-destructive pt-0.5">
                    {phoneError}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground pt-0.5">
                    Será usado para lembretes via WhatsApp (em breve).
                  </p>
                )}
              </div>

              {/* Toggle 1: Lembretes por email + Frequência */}
              <div className="p-4 rounded-2xl border border-border/50 bg-background/30 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-foreground">
                      Receber lembretes por email
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Avisos automáticos das suas contas (sempre ao meio-dia).
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifyEmail}
                    onClick={() => setNotifyEmail(!notifyEmail)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${notifyEmail ? "bg-primary" : "bg-muted"
                      }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${notifyEmail ? "translate-x-5" : "translate-x-0"
                        }`}
                    />
                  </button>
                </div>

                {notifyEmail && (
                  <div className="pt-3 border-t border-border/40 space-y-1.5 animate-in fade-in duration-200">
                    <label className="text-xs font-medium text-muted-foreground">
                      Frequência dos avisos
                    </label>
                    <select
                      value={emailFrequency}
                      onChange={(e) => setEmailFrequency(e.target.value)}
                      className="w-full h-10 px-3 py-2 rounded-xl border border-border bg-background/80 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                    >
                      {EMAIL_FREQUENCIES.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Toggle 2: CSV mensal por email */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-border/50 bg-background/30">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-foreground">
                    Receber CSV mensal por email
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Envio automático no último dia de cada mês às 17h.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifyCsv}
                  onClick={() => setNotifyCsv(!notifyCsv)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${notifyCsv ? "bg-primary" : "bg-muted"
                    }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-background shadow-sm transition-transform ${notifyCsv ? "translate-x-5" : "translate-x-0"
                      }`}
                  />
                </button>
              </div>

              {savedMessage && (
                <p className="text-xs font-medium text-income text-center">
                  {savedMessage}
                </p>
              )}

              {/* Notificações Push no aparelho (PWA) */}
              <div className="p-4 rounded-2xl border border-border/50 bg-background/30 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Bell className="w-4 h-4 text-primary" />
                      Notificações neste aparelho
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Receba avisos de contas direto na tela do celular ou computador.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleEnablePush}
                    disabled={pushLoading}
                    className="shrink-0 rounded-xl cursor-pointer"
                  >
                    {pushLoading ? "Ativando..." : "Ativar"}
                  </Button>
                </div>

                {pushMessage && (
                  <p
                    className={`text-xs font-medium ${pushMessage.type === "success"
                      ? "text-income"
                      : "text-destructive"
                      }`}
                  >
                    {pushMessage.text}
                  </p>
                )}
              </div>

              {/* Botão Salvar */}
              <Button
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl font-semibold cursor-pointer"
              >
                {saving ? "Salvando..." : "Salvar alterações"}
              </Button>
            </div>
          )}
        </form>

        {/* Card: Espaço Compartilhado */}
        {workspace && (
          <div className="bg-card/40 rounded-3xl border border-border/50 p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-foreground">
                  Conta compartilhada
                </h2>
                <p className="text-xs text-muted-foreground">
                  Compartilhe lançamentos e categorias com outra pessoa usando e-mails diferentes.
                </p>
              </div>
            </div>

            {/* Lista de membros */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Pessoas neste espaço ({workspace.members.length})
              </p>
              <div className="space-y-2">
                {workspace.members.map((member) => (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-border/40 bg-background/40"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {member.full_name}
                        {member.user_id === user?.id && (
                          <span className="ml-2 text-xs text-primary">(você)</span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Código de convite */}
            <div className="p-4 rounded-2xl border border-border/50 bg-background/30 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Código de convite deste espaço
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-3 py-2 rounded-xl bg-background/80 border border-border font-mono text-sm font-bold tracking-widest text-foreground">
                  {workspace.invite_code}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyCode}
                  className="h-10 rounded-xl cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-income" /> : <Copy className="w-4 h-4" />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleRegenerateCode}
                  disabled={wsLoading}
                  title="Gerar novo código"
                  className="h-10 rounded-xl cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Envie este código para a outra pessoa colar no perfil dela.
              </p>
            </div>

            {/* Entrar no espaço de outra pessoa */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-muted-foreground">
                Recebeu um código? Entre em outro espaço
              </label>
              <div className="flex gap-2">
                <Input
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                  placeholder="Digite o código (ex: A1B2C3D4)"
                  className="bg-background/60 rounded-xl h-10 uppercase font-mono"
                />
                <Button
                  type="button"
                  onClick={handleJoinWorkspace}
                  disabled={wsLoading || !inviteCodeInput.trim()}
                  className="h-10 rounded-xl cursor-pointer shrink-0"
                >
                  Entrar
                </Button>
              </div>
            </div>

            {wsMessage && (
              <p
                className={`text-xs font-medium ${wsMessage.type === "success" ? "text-income" : "text-destructive"
                  }`}
              >
                {wsMessage.text}
              </p>
            )}

            {/* Sair do espaço compartilhado (só aparece se houver 2+ pessoas) */}
            {workspace.members.length > 1 && (
              <div className="pt-2 border-t border-border/40">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleLeaveWorkspace}
                  disabled={wsLoading}
                  className="w-full rounded-xl text-destructive hover:text-destructive cursor-pointer"
                >
                  Sair do espaço compartilhado
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}