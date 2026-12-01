import { useState, useEffect, useCallback } from "react";
import { supabase } from "../integrations/supabase/client";
import { useAuth } from "./use-auth";

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  type?: string;
  parent_id?: string | null;
  is_fixed?: boolean;
}

export interface Transaction {
  id: string;
  user_id?: string;
  updated_by?: string | null;
  updated_at?: string | null;
  created_at?: string;
  category_id: string;
  description: string;
  amount: number;
  date: string;
  type: string;
  status: string;
}

interface WorkspaceMemberInfo {
  user_id: string;
  full_name?: string | null;
}

interface WorkspaceInfoResponse {
  members?: WorkspaceMemberInfo[];
}

export interface ImportedTransactionInput {
  date: string;
  type: "expense" | "income" | "investment";
  category_name: string;
  description: string;
  amount: number;
  status: "paid" | "pending";
}

const SKIPPED_FIXED_STORAGE_KEY = "foca_skipped_fixed";

export function useFinance() {
  const { user } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [membersById, setMembersById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const fetchFinanceData = useCallback(async () => {
    if (!user) return;

    const [catRes, txRes, wsRes] = await Promise.all([
      supabase
        .from("categories")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("transactions")
        .select("*")
        .order("date", { ascending: true }),
      supabase.rpc("get_my_workspace_info"),
    ]);

    if (catRes.error) {
      console.error("Erro ao carregar categorias:", catRes.error);
    } else {
      setCategories(catRes.data || []);
    }

    if (txRes.error) {
      console.error("Erro ao carregar transações:", txRes.error);
    } else {
      setTransactions(txRes.data || []);
    }

    if (wsRes.error) {
      console.error("Erro ao carregar membros do espaço:", wsRes.error);
    } else {
      const wsData = wsRes.data as WorkspaceInfoResponse | null;
      if (wsData?.members) {
        const map: Record<string, string> = {};
        for (const m of wsData.members) {
          map[m.user_id] = (m.full_name || "Usuário").trim().split(" ")[0];
        }
        setMembersById(map);
      }
    }

    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (!user) return;

    fetchFinanceData();

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchFinanceData();
      }, 300);
    };

    const channel = supabase
      .channel(`finance-sync-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "categories" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions" },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [user, fetchFinanceData]);

  // Função para adicionar Transação
  const addTransaction = async (
    categoryId: string,
    description: string,
    amount: number,
    date: string,
    type: string
  ) => {
    if (!user) return null;

    const newTx = {
      user_id: user.id,
      category_id: categoryId,
      description: description || "Lançamento",
      amount,
      date,
      type,
      status: type === "expense" ? "pending" : "paid", // Gastos entram pendentes para mostrar o vencimento
    };

    const { data, error } = await supabase
      .from("transactions")
      .insert([newTx])
      .select()
      .single();

    if (error) {
      console.error("Erro ao criar transação:", error);
      alert("Erro ao gravar lançamento.");
      return null;
    }

    setTransactions((prev) => [...prev, data]);
    return data;
  };

  // Cria categoria com tipo e subcategoria (parent_id)
  const addCategory = async (
    name: string,
    color: string,
    icon: string,
    type: string,
    parentId: string | null
  ) => {
    if (!user) return null;

    const newCat = {
      user_id: user.id,
      name,
      color,
      icon,
      type,
      parent_id: parentId,
    };

    const { data, error } = await supabase
      .from("categories")
      .insert([newCat])
      .select()
      .single();

    if (error) {
      console.error("Erro ao criar categoria:", error);
      alert("Erro ao criar categoria.");
      return null;
    }

    setCategories((prev) => [...prev, data]);
    return data;
  };

  // Excluir categoria inteira e limpar travas locais associadas
  const deleteCategory = async (id: string) => {
    if (!user) return false;

    const { error } = await supabase
      .from("categories")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Erro ao excluir categoria:", error);
      alert("Erro ao excluir categoria.");
      return false;
    }

    try {
      const raw = localStorage.getItem(SKIPPED_FIXED_STORAGE_KEY);
      if (raw) {
        const filtered = (JSON.parse(raw) as string[]).filter(
          (entry) => !entry.startsWith(`${id}::`)
        );
        localStorage.setItem(SKIPPED_FIXED_STORAGE_KEY, JSON.stringify(filtered));
      }
    } catch {
      // ignora erro de storage
    }

    setCategories((prev) => prev.filter((cat) => cat.id !== id));
    setTransactions((prev) => prev.filter((tx) => tx.category_id !== id));
    return true;
  };

  // Atualizar lançamento existente
  const updateTransaction = async (
    id: string,
    description: string,
    amount: number,
    date: string
  ) => {
    if (!user) return null;

    const { data, error } = await supabase
      .from("transactions")
      .update({
        description: description || "Lançamento",
        amount,
        date,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Erro ao atualizar transação:", error);
      alert("Erro ao atualizar lançamento.");
      return null;
    }

    setTransactions((prev) => prev.map((tx) => (tx.id === id ? data : tx)));
    return data;
  };

  // Excluir lançamento individual
  const deleteTransaction = async (id: string) => {
    if (!user) return false;

    const { error } = await supabase
      .from("transactions")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Erro ao excluir transação:", error);
      alert("Erro ao excluir lançamento.");
      return false;
    }

    setTransactions((prev) => prev.filter((tx) => tx.id !== id));
    return true;
  };

  // Alternar entre Pago e Pendente ao clicar em "Paguei"
  const toggleTransactionStatus = async (id: string, currentStatus: string) => {
    if (!user) return false;
    const newStatus = currentStatus === "paid" ? "pending" : "paid";

    const { data, error } = await supabase
      .from("transactions")
      .update({ status: newStatus })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Erro ao alterar estado:", error);
      return false;
    }

    setTransactions((prev) => prev.map((tx) => (tx.id === id ? data : tx)));
    return true;
  };

  // Fixar ou desfixar uma categoria
  const toggleCategoryFixed = async (id: string, currentFixed: boolean) => {
    if (!user) return false;

    const { data, error } = await supabase
      .from("categories")
      .update({ is_fixed: !currentFixed })
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Erro ao fixar categoria:", error);
      return false;
    }

    setCategories((prev) => prev.map((cat) => (cat.id === id ? data : cat)));
    return true;
  };

  // Replica automaticamente gastos de categorias fixas apenas para meses futuros ainda vazios e não excluídos
  const syncFixedExpenses = async (targetDate: Date, syncedKeys: Set<string>) => {
    if (!user || loading) return;

    const year = targetDate.getFullYear();
    const month = targetDate.getMonth() + 1;
    const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
    const lastDayOfMonth = new Date(year, month, 0).getDate();

    let skippedKeys = new Set<string>();
    try {
      const raw = localStorage.getItem(SKIPPED_FIXED_STORAGE_KEY);
      if (raw) skippedKeys = new Set(JSON.parse(raw));
    } catch {
      skippedKeys = new Set();
    }

    const fixedCategories = categories.filter((cat) => cat.is_fixed);

    for (const cat of fixedCategories) {
      const syncKey = `${cat.id}-${monthPrefix}`;
      if (syncedKeys.has(syncKey)) continue;
      syncedKeys.add(syncKey);

      // 1. Não recria se o usuário excluiu este item neste mês
      if (skippedKeys.has(`${cat.id}::${monthPrefix}`)) continue;

      // 2. Não altera meses que já possuem qualquer lançamento para esta categoria
      const hasInMonth = transactions.some(
        (tx) => tx.category_id === cat.id && tx.date.startsWith(monthPrefix)
      );
      if (hasInMonth) continue;

      // 3. Busca somente lançamentos estritamente anteriores (nunca retroage para meses passados)
      const previousTxs = transactions
        .filter((tx) => tx.category_id === cat.id && tx.date < `${monthPrefix}-01`)
        .sort((a, b) => b.date.localeCompare(a.date));

      if (previousTxs.length === 0) continue;

      const lastTx = previousTxs[0];
      const originalDay = Number(lastTx.date.split("-")[2]) || 1;
      const safeDay = Math.min(originalDay, lastDayOfMonth);
      const newDate = `${monthPrefix}-${String(safeDay).padStart(2, "0")}`;

      await addTransaction(
        cat.id,
        lastTx.description,
        Number(lastTx.amount),
        newDate,
        cat.type || "expense"
      );
    }
  };

  const normalizeText = (str: string) =>
    str
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  // Importa categorias faltantes e lançamentos em lote
  const importTransactionsBatch = async (items: ImportedTransactionInput[]) => {
    if (!user || items.length === 0) return { inserted: 0, createdCategories: 0 };

    // 1. Mapeia categorias já existentes (por nome normalizado + tipo)
    const existingMap = new Map<string, Category>();
    categories.forEach((cat) => {
      existingMap.set(`${normalizeText(cat.name)}::${cat.type || "expense"}`, cat);
    });

    // 2. Identifica categorias novas necessárias
    const categoriesToCreate: {
      user_id: string;
      name: string;
      color: string;
      icon: string;
      type: string;
      parent_id: null;
    }[] = [];

    const queuedNewKeys = new Set<string>();

    for (const item of items) {
      const key = `${normalizeText(item.category_name)}::${item.type}`;
      if (!existingMap.has(key) && !queuedNewKeys.has(key)) {
        queuedNewKeys.add(key);
        categoriesToCreate.push({
          user_id: user.id,
          name: item.category_name.trim(),
          color: "var(--chart-1)",
          icon: "briefcase",
          type: item.type,
          parent_id: null,
        });
      }
    }

    let createdCats: Category[] = [];
    if (categoriesToCreate.length > 0) {
      const { data, error } = await supabase
        .from("categories")
        .insert(categoriesToCreate)
        .select();

      if (error) {
        console.error("Erro ao criar categorias da planilha:", error);
        throw new Error("Não foi possível criar as novas categorias.");
      }

      createdCats = data || [];
      createdCats.forEach((cat) => {
        existingMap.set(`${normalizeText(cat.name)}::${cat.type || "expense"}`, cat);
      });
      setCategories((prev) => [...prev, ...createdCats]);
    }

    // 3. Monta os lançamentos vinculando aos IDs das categorias
    const txsToInsert = items
      .map((item) => {
        const key = `${normalizeText(item.category_name)}::${item.type}`;
        const cat = existingMap.get(key);
        if (!cat) return null;

        return {
          user_id: user.id,
          category_id: cat.id,
          description: item.description?.trim() || "Lançamento",
          amount: Number(item.amount),
          date: item.date,
          type: item.type,
          status: item.type === "expense" ? item.status : "paid",
        };
      })
      .filter((tx): tx is NonNullable<typeof tx> => tx !== null);

    if (txsToInsert.length === 0) {
      return { inserted: 0, createdCategories: createdCats.length };
    }

    const { data: insertedTxs, error: txError } = await supabase
      .from("transactions")
      .insert(txsToInsert)
      .select();

    if (txError) {
      console.error("Erro ao inserir lançamentos em lote:", txError);
      throw new Error("Erro ao salvar os lançamentos importados.");
    }

    if (insertedTxs) {
      setTransactions((prev) =>
        [...prev, ...insertedTxs].sort((a, b) => a.date.localeCompare(b.date))
      );
    }

    return {
      inserted: insertedTxs?.length || 0,
      createdCategories: createdCats.length,
    };
  };

  return {
    categories,
    transactions,
    membersById,
    loadingCategories: loading,
    addCategory,
    deleteCategory,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    toggleTransactionStatus,
    toggleCategoryFixed,
    syncFixedExpenses,
    importTransactionsBatch,
  };
}