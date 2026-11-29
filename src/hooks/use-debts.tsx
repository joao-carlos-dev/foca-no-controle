import { useState, useEffect, useCallback } from "react";
import { supabase } from "../integrations/supabase/client";
import { useAuth } from "./use-auth";

export interface DebtReceivable {
  id: string;
  name: string;
  total_amount: number;
  type: "debt" | "receivable";
}

export interface DebtPayment {
  id: string;
  debt_id: string;
  amount: number;
  description: string;
  date: string;
}

export interface ImportedDebtInput {
  name: string;
  total_amount: number;
  type: "debt" | "receivable";
}

export interface ImportedDebtPaymentInput {
  debt_name: string;
  amount: number;
  description: string;
  date: string;
  debt_type: "debt" | "receivable";
}

export function useDebts() {
  const { user } = useAuth();
  const [items, setItems] = useState<DebtReceivable[]>([]);
  const [payments, setPayments] = useState<DebtPayment[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    if (!user) return;

    const [itemsRes, paymentsRes] = await Promise.all([
      supabase.from("debts_receivables").select("*").order("created_at", { ascending: true }),
      supabase.from("debt_payments").select("*").order("date", { ascending: false }),
    ]);

    if (!itemsRes.error) setItems(itemsRes.data || []);
    if (!paymentsRes.error) setPayments(paymentsRes.data || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;

    fetchAll();

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchAll();
      }, 300);
    };

    const channel = supabase
      .channel(`debts-sync-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "debts_receivables" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "debt_payments" },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [user, fetchAll]);

  const addItem = async (name: string, totalAmount: number, type: "debt" | "receivable") => {
    if (!user) return null;
    const { data, error } = await supabase
      .from("debts_receivables")
      .insert([{ user_id: user.id, name, total_amount: totalAmount, type }])
      .select()
      .single();

    if (error) {
      console.error("Erro ao criar registo:", error);
      return null;
    }
    setItems((prev) => [...prev, data]);
    return data;
  };

  const updateItem = async (id: string, name: string, totalAmount: number) => {
    if (!user) return false;
    const { data, error } = await supabase
      .from("debts_receivables")
      .update({ name, total_amount: totalAmount })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Erro ao atualizar registo:", error);
      return false;
    }
    setItems((prev) => prev.map((item) => (item.id === id ? data : item)));
    return true;
  };

  const deleteItem = async (id: string) => {
    if (!user) return false;
    const { error } = await supabase.from("debts_receivables").delete().eq("id", id);
    if (error) {
      console.error("Erro ao excluir registo:", error);
      return false;
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
    setPayments((prev) => prev.filter((p) => p.debt_id !== id));
    return true;
  };

  const addPayment = async (debtId: string, amount: number, description: string, date: string) => {
    if (!user) return false;
    const { data, error } = await supabase
      .from("debt_payments")
      .insert([{ user_id: user.id, debt_id: debtId, amount, description: description || "Pagamento", date }])
      .select()
      .single();

    if (error) {
      console.error("Erro ao registar lançamento:", error);
      return false;
    }
    setPayments((prev) => [data, ...prev]);
    return true;
  };

  const updatePayment = async (id: string, amount: number, description: string, date: string) => {
    if (!user) return false;
    const { data, error } = await supabase
      .from("debt_payments")
      .update({ amount, description: description || "Pagamento", date })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Erro ao editar lançamento:", error);
      return false;
    }
    setPayments((prev) => prev.map((p) => (p.id === id ? data : p)));
    return true;
  };

  const deletePayment = async (id: string) => {
    if (!user) return false;
    const { error } = await supabase.from("debt_payments").delete().eq("id", id);
    if (error) {
      console.error("Erro ao excluir lançamento:", error);
      return false;
    }
    setPayments((prev) => prev.filter((p) => p.id !== id));
    return true;
  };

  const normalizeText = (str: string) =>
    str
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const importDebtsBatch = async (
    debtsToImport: ImportedDebtInput[],
    paymentsToImport: ImportedDebtPaymentInput[]
  ) => {
    if (!user || (debtsToImport.length === 0 && paymentsToImport.length === 0)) {
      return { createdDebts: 0, createdPayments: 0 };
    }

    // 1. Mapeia dívidas/valores a receber já existentes pelo nome normalizado + tipo
    const debtMap = new Map<string, DebtReceivable>();
    items.forEach((d) => {
      debtMap.set(`${normalizeText(d.name)}::${d.type}`, d);
    });

    // 2. Identifica dívidas novas (incluindo alguma referenciada só em pagamentos)
    const toCreate: {
      user_id: string;
      name: string;
      total_amount: number;
      type: "debt" | "receivable";
    }[] = [];
    const queuedKeys = new Set<string>();

    for (const d of debtsToImport) {
      const key = `${normalizeText(d.name)}::${d.type}`;
      if (!debtMap.has(key) && !queuedKeys.has(key)) {
        queuedKeys.add(key);
        toCreate.push({
          user_id: user.id,
          name: d.name.trim(),
          total_amount: Number(d.total_amount),
          type: d.type,
        });
      }
    }

    for (const p of paymentsToImport) {
      const key = `${normalizeText(p.debt_name)}::${p.debt_type}`;
      if (!debtMap.has(key) && !queuedKeys.has(key)) {
        queuedKeys.add(key);
        toCreate.push({
          user_id: user.id,
          name: p.debt_name.trim(),
          total_amount: Number(p.amount),
          type: p.debt_type,
        });
      }
    }

    let createdDebts: DebtReceivable[] = [];
    if (toCreate.length > 0) {
      const { data, error } = await supabase
        .from("debts_receivables")
        .insert(toCreate)
        .select();

      if (error) {
        console.error("Erro ao importar dívidas:", error);
        throw new Error("Não foi possível salvar as dívidas importadas.");
      }

      createdDebts = data || [];
      createdDebts.forEach((d) => {
        debtMap.set(`${normalizeText(d.name)}::${d.type}`, d);
      });
      setItems((prev) => [...prev, ...createdDebts]);
    }

    // 3. Vincula e insere os pagamentos das dívidas
    const paymentsPayload = paymentsToImport
      .map((p) => {
        const debt = debtMap.get(`${normalizeText(p.debt_name)}::${p.debt_type}`);
        if (!debt) return null;
        return {
          user_id: user.id,
          debt_id: debt.id,
          amount: Number(p.amount),
          description: p.description?.trim() || "Pagamento",
          date: p.date,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    let createdPayments: DebtPayment[] = [];
    if (paymentsPayload.length > 0) {
      const { data, error } = await supabase
        .from("debt_payments")
        .insert(paymentsPayload)
        .select();

      if (error) {
        console.error("Erro ao importar pagamentos de dívidas:", error);
        throw new Error("Não foi possível salvar os pagamentos das dívidas.");
      }

      createdPayments = data || [];
      setPayments((prev) =>
        [...createdPayments, ...prev].sort((a, b) => b.date.localeCompare(a.date))
      );
    }

    return {
      createdDebts: createdDebts.length,
      createdPayments: createdPayments.length,
    };
  };

  return {
    items,
    payments,
    loading,
    addItem,
    updateItem,
    deleteItem,
    addPayment,
    updatePayment,
    deletePayment,
    importDebtsBatch
  };
}