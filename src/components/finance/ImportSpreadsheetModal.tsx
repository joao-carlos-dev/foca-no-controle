import { useState, useRef } from "react";
import * as XLSX from "xlsx";
import { Upload, FileSpreadsheet, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/button";
import { supabase } from "../../integrations/supabase/client";
import { formatCurrency } from "../../lib/format";
import type { Category, ImportedTransactionInput } from "../../hooks/use-finance";
import type {
  DebtReceivable,
  ImportedDebtInput,
  ImportedDebtPaymentInput,
} from "../../hooks/use-debts";

interface ImportSpreadsheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingCategories: Category[];
  existingDebts: DebtReceivable[];
  referenceYear: number;
  onConfirmImportTransactions: (
    items: ImportedTransactionInput[]
  ) => Promise<{ inserted: number; createdCategories: number }>;
  onConfirmImportDebts: (
    debts: ImportedDebtInput[],
    payments: ImportedDebtPaymentInput[]
  ) => Promise<{ createdDebts: number; createdPayments: number }>;
}

const TYPE_LABELS: Record<string, { label: string; className: string }> = {
  income: { label: "Receita", className: "bg-income/15 text-income" },
  expense: { label: "Gasto", className: "bg-warning/15 text-warning" },
  investment: { label: "Investimento", className: "bg-sky-500/15 text-sky-500" },
  debt: { label: "Dívida", className: "bg-destructive/15 text-destructive" },
  receivable: { label: "A receber", className: "bg-income/15 text-income" },
};

export function ImportSpreadsheetModal({
  isOpen,
  onClose,
  existingCategories,
  existingDebts,
  referenceYear,
  onConfirmImportTransactions,
  onConfirmImportDebts,
}: ImportSpreadsheetModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<"upload" | "preview" | "done">("upload");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [aiNotes, setAiNotes] = useState("");

  const [txItems, setTxItems] = useState<ImportedTransactionInput[]>([]);
  const [selectedTx, setSelectedTx] = useState<Set<number>>(new Set());

  const [debtItems, setDebtItems] = useState<ImportedDebtInput[]>([]);
  const [selectedDebts, setSelectedDebts] = useState<Set<number>>(new Set());

  const [paymentItems, setPaymentItems] = useState<ImportedDebtPaymentInput[]>([]);
  const [selectedPayments, setSelectedPayments] = useState<Set<number>>(new Set());

  const [resultInfo, setResultInfo] = useState<{
    inserted: number;
    createdCategories: number;
    createdDebts: number;
    createdPayments: number;
  } | null>(null);

  const resetModal = () => {
    setStep("upload");
    setLoading(false);
    setSaving(false);
    setError("");
    setFileName("");
    setAiNotes("");
    setTxItems([]);
    setSelectedTx(new Set());
    setDebtItems([]);
    setSelectedDebts(new Set());
    setPaymentItems([]);
    setSelectedPayments(new Set());
    setResultInfo(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = () => {
    resetModal();
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError("");
    setFileName(file.name);
    setLoading(true);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });

      const sheetsText = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
        return `=== ABA: ${sheetName} ===\n${csv}`;
      })
        .filter((txt) => txt.trim().length > 0)
        .join("\n\n");

      if (!sheetsText.trim()) {
        throw new Error("A planilha selecionada está vazia.");
      }

      const { data, error: fnError } = await supabase.functions.invoke("import-spreadsheet", {
        body: {
          spreadsheetText: sheetsText,
          existingCategories: existingCategories.map((c) => ({
            name: c.name,
            type: c.type || "expense",
          })),
          existingDebts: existingDebts.map((d) => ({
            name: d.name,
            type: d.type,
          })),
          referenceYear,
        },
      });

      if (fnError) {
        throw new Error(fnError.message || "Erro ao chamar o serviço de leitura.");
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      const extractedTx: ImportedTransactionInput[] = data?.transactions || [];
      const extractedDebts: ImportedDebtInput[] = data?.debts || [];
      const extractedPayments: ImportedDebtPaymentInput[] = data?.debt_payments || [];

      if (
        extractedTx.length === 0 &&
        extractedDebts.length === 0 &&
        extractedPayments.length === 0
      ) {
        throw new Error("Nenhum lançamento ou dívida válida foi encontrado nesta planilha.");
      }

      setTxItems(extractedTx);
      setSelectedTx(new Set(extractedTx.map((_, idx) => idx)));

      setDebtItems(extractedDebts);
      setSelectedDebts(new Set(extractedDebts.map((_, idx) => idx)));

      setPaymentItems(extractedPayments);
      setSelectedPayments(new Set(extractedPayments.map((_, idx) => idx)));

      setAiNotes(data?.notes || "");
      setStep("preview");
    } catch (err: any) {
      setError(err.message || "Não foi possível ler a planilha.");
    } finally {
      setLoading(false);
    }
  };

  const toggleInSet = (
    setter: React.Dispatch<React.SetStateAction<Set<number>>>,
    idx: number
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const totalSelected = selectedTx.size + selectedDebts.size + selectedPayments.size;
  const totalFound = txItems.length + debtItems.length + paymentItems.length;

  const toggleAll = () => {
    if (totalSelected === totalFound) {
      setSelectedTx(new Set());
      setSelectedDebts(new Set());
      setSelectedPayments(new Set());
    } else {
      setSelectedTx(new Set(txItems.map((_, idx) => idx)));
      setSelectedDebts(new Set(debtItems.map((_, idx) => idx)));
      setSelectedPayments(new Set(paymentItems.map((_, idx) => idx)));
    }
  };

  const handleConfirm = async () => {
    if (totalSelected === 0) return;

    setSaving(true);
    setError("");
    try {
      const chosenTx = txItems.filter((_, idx) => selectedTx.has(idx));
      const chosenDebts = debtItems.filter((_, idx) => selectedDebts.has(idx));
      const chosenPayments = paymentItems.filter((_, idx) => selectedPayments.has(idx));

      const [txRes, debtRes] = await Promise.all([
        chosenTx.length > 0
          ? onConfirmImportTransactions(chosenTx)
          : Promise.resolve({ inserted: 0, createdCategories: 0 }),
        chosenDebts.length > 0 || chosenPayments.length > 0
          ? onConfirmImportDebts(chosenDebts, chosenPayments)
          : Promise.resolve({ createdDebts: 0, createdPayments: 0 }),
      ]);

      setResultInfo({
        inserted: txRes.inserted,
        createdCategories: txRes.createdCategories,
        createdDebts: debtRes.createdDebts,
        createdPayments: debtRes.createdPayments,
      });
      setStep("done");
    } catch (err: any) {
      setError(err.message || "Erro ao salvar os dados importados.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onClose={handleClose} title="Importar planilha com IA">
      <div className="space-y-4 mt-2">
        {step === "upload" && (
          <>
            <p className="text-xs text-muted-foreground">
              Envie sua planilha (.xlsx, .xls ou .csv). A IA separa automaticamente receitas, gastos, investimentos, dívidas e pagamentos para você revisar antes de salvar.
            </p>

            <label className="flex flex-col items-center justify-center gap-3 p-8 rounded-2xl border-2 border-dashed border-border/70 bg-background/40 hover:bg-accent/10 transition-colors cursor-pointer text-center">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                disabled={loading}
                className="hidden"
              />
              {loading ? (
                <>
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Analisando {fileName}...
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Isso costuma levar apenas alguns segundos.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-full bg-primary/15 flex items-center justify-center text-primary">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Clique para escolher uma planilha
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Formatos aceitos: Excel (.xlsx, .xls) ou CSV
                    </p>
                  </div>
                </>
              )}
            </label>

            <p className="text-[11px] text-muted-foreground/80">
              Dica: evite planilhas com CPF ou números de conta bancária. Apenas datas, categorias e valores são necessários.
            </p>
          </>
        )}

        {step === "preview" && (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <FileSpreadsheet className="w-4 h-4 text-primary" />
                {totalSelected} de {totalFound} selecionados
              </span>
              <button
                type="button"
                onClick={toggleAll}
                className="text-primary hover:underline cursor-pointer font-medium"
              >
                {totalSelected === totalFound ? "Desmarcar todos" : "Marcar todos"}
              </button>
            </div>

            {aiNotes && (
              <p className="text-xs text-muted-foreground bg-accent/20 px-3 py-2 rounded-xl">
                {aiNotes}
              </p>
            )}

            <div className="max-h-80 overflow-y-auto space-y-4 pr-1">
              {/* 1. Lançamentos (Receitas, Gastos, Investimentos) */}
              {txItems.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Lançamentos ({selectedTx.size}/{txItems.length})
                  </p>
                  {txItems.map((item, idx) => {
                    const checked = selectedTx.has(idx);
                    const typeBadge = TYPE_LABELS[item.type] || TYPE_LABELS.expense;
                    const [y, m, d] = item.date.split("-");

                    return (
                      <label
                        key={`tx-${idx}`}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "border-border bg-background/70"
                            : "border-border/40 bg-background/20 opacity-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleInSet(setSelectedTx, idx)}
                            className="rounded cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-foreground truncate">
                                {item.category_name}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${typeBadge.className}`}>
                                {typeBadge.label}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {d}/{m}/{y}
                              {item.description && item.description !== "Lançamento"
                                ? ` • ${item.description}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <span className="font-bold text-foreground shrink-0">
                          {formatCurrency(item.amount)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* 2. Dívidas e Valores a Receber */}
              {debtItems.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-warning">
                    Dívidas / A Receber ({selectedDebts.size}/{debtItems.length})
                  </p>
                  {debtItems.map((debt, idx) => {
                    const checked = selectedDebts.has(idx);
                    const typeBadge = TYPE_LABELS[debt.type] || TYPE_LABELS.debt;

                    return (
                      <label
                        key={`debt-${idx}`}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "border-border bg-background/70"
                            : "border-border/40 bg-background/20 opacity-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleInSet(setSelectedDebts, idx)}
                            className="rounded cursor-pointer shrink-0"
                          />
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="font-semibold text-foreground truncate">
                              {debt.name}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${typeBadge.className}`}>
                              {typeBadge.label}
                            </span>
                          </div>
                        </div>
                        <span className="font-bold text-foreground shrink-0">
                          {formatCurrency(debt.total_amount)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* 3. Pagamentos de Dívidas */}
              {paymentItems.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Pagamentos de Dívidas ({selectedPayments.size}/{paymentItems.length})
                  </p>
                  {paymentItems.map((pay, idx) => {
                    const checked = selectedPayments.has(idx);
                    const [y, m, d] = pay.date.split("-");

                    return (
                      <label
                        key={`pay-${idx}`}
                        className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "border-border bg-background/70"
                            : "border-border/40 bg-background/20 opacity-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleInSet(setSelectedPayments, idx)}
                            className="rounded cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="font-semibold text-foreground truncate block">
                              {pay.debt_name}
                            </span>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {d}/{m}/{y}
                              {pay.description && pay.description !== "Pagamento"
                                ? ` • ${pay.description}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <span className="font-bold text-foreground shrink-0">
                          {formatCurrency(pay.amount)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={resetModal} className="cursor-pointer">
                Trocar arquivo
              </Button>
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={saving || totalSelected === 0}
                className="cursor-pointer rounded-xl px-5"
              >
                {saving ? "Importando..." : `Importar (${totalSelected})`}
              </Button>
            </div>
          </>
        )}

        {step === "done" && resultInfo && (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-income mx-auto" />
            <div className="space-y-1">
              <p className="text-base font-bold text-foreground">
                Importação concluída!
              </p>
              <p className="text-xs text-muted-foreground">
                {resultInfo.inserted} lançamento(s)
                {resultInfo.createdCategories > 0 ? `, ${resultInfo.createdCategories} nova(s) categoria(s)` : ""}
                {resultInfo.createdDebts > 0 ? `, ${resultInfo.createdDebts} dívida(s)` : ""}
                {resultInfo.createdPayments > 0 ? ` e ${resultInfo.createdPayments} pagamento(s) de dívida` : ""}
                .
              </p>
            </div>
            <Button type="button" onClick={handleClose} className="rounded-xl px-6 cursor-pointer">
              Ver na Dashboard
            </Button>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </Dialog>
  );
}