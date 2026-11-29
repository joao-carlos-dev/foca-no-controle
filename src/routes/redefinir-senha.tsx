import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Lock, CheckCircle2, AlertCircle, Eye, EyeOff } from "lucide-react";
import { supabase } from "../integrations/supabase/client";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import logo from "../assets/logo_foca.png";

export default function RedefinirSenha() {
  const navigate = useNavigate();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [checkingSession, setCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    // 1. Verifica se o link do e-mail já criou a sessão de recuperação
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) {
        setHasValidSession(true);
      }
      setCheckingSession(false);
    });

    // 2. Escuta o evento PASSWORD_RECOVERY caso o token na URL ainda esteja sendo processado
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" || session) {
        setHasValidSession(true);
        setCheckingSession(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 6) {
      setError("A nova senha precisa ter pelo menos 6 caracteres.");
      return;
    }

    if (password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        throw updateError;
      }

      setSuccess(true);
      setTimeout(() => {
        navigate("/", { replace: true });
      }, 2000);
    } catch (err: any) {
      setError(err.message || "Não foi possível atualizar a senha. Tente solicitar um novo link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="w-full max-w-md bg-card border border-border/60 rounded-3xl p-8 shadow-sm space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-full flex items-center justify-center">
            <img src={logo} alt="Foca no Controle" className="w-12 h-12 object-contain" />
          </div>
          <h1 className="text-2xl font-bold text-primary">Foca no Controle</h1>
          <p className="text-sm text-muted-foreground">
            Defina sua nova senha de acesso.
          </p>
        </div>

        {checkingSession ? (
          <p className="text-center text-sm text-muted-foreground py-6">
            Validando link de recuperação...
          </p>
        ) : success ? (
          <div className="py-4 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-income mx-auto" />
            <div className="space-y-1">
              <p className="text-base font-bold text-foreground">
                Senha alterada com sucesso!
              </p>
              <p className="text-xs text-muted-foreground">
                Redirecionando para a Dashboard...
              </p>
            </div>
          </div>
        ) : !hasValidSession ? (
          <div className="space-y-4 text-center">
            <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs text-left">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Link inválido ou expirado. Volte para a tela de login e solicite uma nova recuperação de senha.
              </span>
            </div>
            <Link to="/login" className="block">
              <Button className="w-full rounded-xl cursor-pointer">
                Ir para o login
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Nova senha</label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="bg-background/60 rounded-xl h-11 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Confirmar nova senha</label>
              <Input
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Digite a nova senha novamente"
                className="bg-background/60 rounded-xl h-11"
                required
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl font-semibold gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {loading ? "Salvando..." : "Salvar nova senha"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}