import React, { useState } from "react";
import { createToolAction, interpretNovaCommand, NOVA_TOOLS } from "./tools.js";

export default function NovaPanel({ project, selectedId, playhead, askNova, onAction, makeId }) {
  const [input, setInput] = useState("");
  const [proposal, setProposal] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (!input.trim() || busy) return;
    setProposal(null);
    setBusy(true);
    try {
      const context = { project, selectedId, playhead };
      const result = askNova
        ? await askNova({ message: input.trim(), context, tools: NOVA_TOOLS })
        : { call: interpretNovaCommand(input) };
      const action = createToolAction(result?.call, context, makeId);
      setProposal(action);
      setMessage(result?.message || (action ? "راجع الإجراء قبل تطبيقه." : "لم أفهم الطلب. جرّب تقسيم، حذف، 16:9 أو نص متبوعاً بالنص."));
    } catch {
      setMessage("تعذر الاتصال بخدمة NOVA.");
    } finally { setBusy(false); }
  }
  return <aside className="studio-panel nova-panel" dir="rtl">
    <h2>NOVA</h2>
    <p>{askNova ? "مساعد المشروع" : "أوامر محلية للخط الزمني"}</p>
    <form onSubmit={submit}>
      <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="مثال: تقسيم" aria-label="طلب إلى NOVA" />
      <button disabled={busy || !input.trim()}>{busy ? "جارٍ التنفيذ" : "إرسال"}</button>
    </form>
    {message && <p role="status">{message}</p>}
    {proposal && <div className="nova-proposal">
      <code dir="ltr">{proposal.type}{proposal.value ? ": " + proposal.value : ""}</code>
      <button onClick={() => { const applied = onAction(proposal); setProposal(null); setMessage(applied ? "تم تطبيق الإجراء." : "تعذر تطبيق الإجراء على الخط الزمني الحالي."); }}>تطبيق</button>
      <button onClick={() => setProposal(null)}>إلغاء</button>
    </div>}
  </aside>;
}
